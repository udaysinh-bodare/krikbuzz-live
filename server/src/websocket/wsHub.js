import { WebSocket, WebSocketServer } from 'ws';
import { eventBroker } from '../config/redis.js';
import { logger } from '../utils/logger.js';
import { getBallsSince } from '../services/matchService.js';

const MAX_BUFFERED_BYTES = 1024 * 1024; // 1 MB backpressure limit for slow clients
const HEARTBEAT_INTERVAL_MS = 30_000;

/**
 * Pure replay/live handoff state machine helper (exported for direct unit testing).
 * Guarantees zero missed balls and zero duplicates during `since` replay while live
 * deliveries arrive concurrently.
 */
export function createClientSession({ ws, matchId, since, sendFn }) {
  const hasReplay = since !== null && since !== undefined;
  return {
    ws,
    matchId,
    state: hasReplay ? 'REPLAYING' : 'LIVE',
    lastSentSeq: hasReplay ? Math.max(0, Number(since) || 0) : 0,
    pendingQueue: [],
    replayedCount: 0,
    closed: false,
    send: sendFn,
  };
}

export function deliverEventToClient(client, event) {
  if (client.closed) return;

  if (event.type === 'ball') {
    const seq = Number(event.seq);
    if (client.state === 'REPLAYING') {
      // Buffer live ball arrivals until DB replay finishes
      client.pendingQueue.push(event);
      return;
    }
    if (seq <= client.lastSentSeq) {
      // Deduplicate already-sent sequence number
      return;
    }
    client.lastSentSeq = seq;
    client.send(event);
    return;
  }

  // Non-ball events (chat, leaderboard_update, commentary_update, match_status)
  if (client.state === 'REPLAYING') {
    client.pendingQueue.push(event);
    return;
  }
  client.send(event);
}

export async function runReplayAndHandoff(client, fetchMissedBalls) {
  const since = client.lastSentSeq;
  try {
    const missedBalls = await fetchMissedBalls(client.matchId, since);
    if (client.closed) return;

    // 1. Send all persisted DB balls strictly in ascending seq order
    const sortedMissed = [...missedBalls].sort((a, b) => Number(a.seq) - Number(b.seq));
    for (const ball of sortedMissed) {
      if (client.closed) return;
      const seq = Number(ball.seq);
      if (seq > client.lastSentSeq) {
        client.lastSentSeq = seq;
        client.replayedCount += 1;
        client.send(ball);
      }
    }

    // 2. Drain any live events buffered during the DB query synchronously.
    //    Because Node's JS event loop is single-threaded between awaits, flipping
    //    client.state = 'LIVE' right after draining makes the handoff atomic.
    while (client.pendingQueue.length > 0) {
      if (client.closed) return;
      const batch = client.pendingQueue.splice(0, client.pendingQueue.length);
      const ballEvents = batch
        .filter((e) => e.type === 'ball')
        .sort((a, b) => Number(a.seq) - Number(b.seq));
      const otherEvents = batch.filter((e) => e.type !== 'ball');

      for (const evt of ballEvents) {
        const seq = Number(evt.seq);
        if (seq > client.lastSentSeq) {
          client.lastSentSeq = seq;
          client.send(evt);
        }
      }
      for (const evt of otherEvents) {
        client.send(evt);
      }
    }

    client.state = 'LIVE';
    client.send({
      type: 'replay_complete',
      matchId: client.matchId,
      since,
      replayedCount: client.replayedCount,
      lastSeq: client.lastSentSeq,
    });
  } catch (err) {
    logger.warn('WebSocket replay failed', { matchId: client.matchId, err: err.message });
    if (!client.closed) {
      client.send({
        type: 'error',
        code: 'REPLAY_FAILED',
        message: 'Failed to replay missed deliveries.',
      });
      client.state = 'LIVE';
    }
  }
}

export function createWsHub({ server, fetchMissedBalls = getBallsSince } = {}) {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
  });

  // matchId -> Set<clientSession>
  const rooms = new Map();
  let totalMessagesSent = 0;

  function addToRoom(matchId, client) {
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(client);
  }

  function removeFromRoom(client) {
    client.closed = true;
    const room = rooms.get(client.matchId);
    if (!room) return;
    room.delete(client);
    if (room.size === 0) rooms.delete(client.matchId);
  }

  function safeSend(ws, client, payload) {
    if (ws.readyState !== WebSocket.OPEN) {
      removeFromRoom(client);
      return;
    }
    // Slow-client backpressure guard
    if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      logger.warn('Terminating slow WebSocket client due to backpressure', {
        matchId: client.matchId,
        bufferedAmount: ws.bufferedAmount,
      });
      removeFromRoom(client);
      ws.terminate();
      return;
    }
    try {
      ws.send(JSON.stringify(payload));
      totalMessagesSent += 1;
    } catch (err) {
      logger.debug('WS send error', { err: err.message });
      removeFromRoom(client);
    }
  }

  const onBrokerEvent = ({ matchId, event }) => {
    const room = rooms.get(matchId);
    if (!room || room.size === 0) return;
    for (const client of Array.from(room)) {
      deliverEventToClient(client, event);
    }
  };

  eventBroker.on('match_event', onBrokerEvent);

  wss.on('connection', async (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const matchId = (reqUrl.searchParams.get('matchId') || 'demo').trim();
    const sinceRaw = reqUrl.searchParams.get('since');
    const sinceParsed =
      sinceRaw !== null && sinceRaw !== '' && Number.isFinite(Number(sinceRaw))
        ? Math.max(0, Math.floor(Number(sinceRaw)))
        : null;

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    const client = createClientSession({
      ws,
      matchId,
      since: sinceParsed,
      sendFn: (payload) => safeSend(ws, client, payload),
    });

    // Attach immediately BEFORE awaiting any DB query so zero live balls are missed
    addToRoom(matchId, client);

    ws.on('close', () => removeFromRoom(client));
    ws.on('error', () => removeFromRoom(client));

    ws.on('message', (raw) => {
      // Optional lightweight client ping support
      try {
        const msg = JSON.parse(String(raw));
        if (msg?.type === 'ping') {
          client.send({ type: 'pong', ts: Date.now() });
        }
      } catch {
        // Ignore malformed non-JSON client messages
      }
    });

    if (sinceParsed !== null) {
      await runReplayAndHandoff(client, fetchMissedBalls);
    } else {
      client.send({
        type: 'connected',
        matchId,
        mode: 'live',
        ts: Date.now(),
      });
    }
  });

  // Heartbeat to prune dead sockets cleanly
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref?.();

  wss.on('close', () => {
    clearInterval(heartbeat);
    eventBroker.off('match_event', onBrokerEvent);
  });

  function getStats() {
    const perMatch = {};
    let totalClients = 0;
    for (const [mId, set] of rooms.entries()) {
      perMatch[mId] = set.size;
      totalClients += set.size;
    }
    return {
      totalClients,
      perMatch,
      totalMessagesSent,
    };
  }

  async function close() {
    clearInterval(heartbeat);
    eventBroker.off('match_event', onBrokerEvent);
    await new Promise((resolve) => wss.close(() => resolve()));
  }

  return { wss, getStats, close };
}
