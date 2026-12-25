import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createClientSession,
  deliverEventToClient,
  runReplayAndHandoff,
} from '../../src/websocket/wsHub.js';

describe('wsHub - safe replay to live handoff', () => {
  it('delivers zero missed balls and zero duplicates when live balls arrive during DB replay', async () => {
    const received = [];
    const client = createClientSession({
      ws: {},
      matchId: 'demo',
      since: 10,
      sendFn: (payload) => received.push(payload),
    });

    assert.equal(client.state, 'REPLAYING');

    let resolveDb;
    const dbPromise = new Promise((resolve) => {
      resolveDb = resolve;
    });

    const replayTask = runReplayAndHandoff(client, () => dbPromise);

    // Simulate live balls committing WHILE the DB replay query is still in-flight!
    // seq=12 is already in the DB snapshot too (duplicate across boundary),
    // seq=13 and seq=14 arrive purely after DB snapshot.
    deliverEventToClient(client, { type: 'ball', seq: 12 });
    deliverEventToClient(client, { type: 'ball', seq: 13 });
    deliverEventToClient(client, { type: 'chat', id: 1, text: 'Huge six!' });
    deliverEventToClient(client, { type: 'ball', seq: 14 });

    // Before replay resolves, NOTHING has been sent out of order
    assert.equal(received.length, 0);

    // Resolve DB replay with [11, 12]
    resolveDb([
      { type: 'ball', seq: 11 },
      { type: 'ball', seq: 12 },
    ]);

    await replayTask;

    // Now client is LIVE
    assert.equal(client.state, 'LIVE');

    // Deliver a duplicate seq=14 and a new seq=15 live
    deliverEventToClient(client, { type: 'ball', seq: 14 });
    deliverEventToClient(client, { type: 'ball', seq: 15 });

    const ballSeqs = received.filter((m) => m.type === 'ball').map((m) => m.seq);
    assert.deepEqual(ballSeqs, [11, 12, 13, 14, 15]);

    const chatEvents = received.filter((m) => m.type === 'chat');
    assert.equal(chatEvents.length, 1);
    assert.equal(chatEvents[0].text, 'Huge six!');

    const replayComplete = received.find((m) => m.type === 'replay_complete');
    assert.ok(replayComplete);
    assert.equal(replayComplete.replayedCount, 2);
    assert.equal(replayComplete.lastSeq, 14);
  });

  it('deduplicates out-of-order DB rows and replays strictly in ascending order', async () => {
    const received = [];
    const client = createClientSession({
      ws: {},
      matchId: 'demo',
      since: 5,
      sendFn: (p) => received.push(p),
    });

    await runReplayAndHandoff(client, async () => [
      { type: 'ball', seq: 8 },
      { type: 'ball', seq: 6 },
      { type: 'ball', seq: 7 },
      { type: 'ball', seq: 5 }, // <= since, must be ignored
    ]);

    assert.deepEqual(
      received.filter((m) => m.type === 'ball').map((m) => m.seq),
      [6, 7, 8]
    );
  });
});
