import { useCallback, useEffect, useRef, useState } from 'react';
import { getWsUrl } from '../services/api';

const MAX_BACKOFF_MS = 16000;
const BASE_BACKOFF_MS = 800;

/**
 * Native WebSocket hook with:
 * - Strict sequence-number deduplication (`lastSeqRef`)
 * - Automatic replay on reconnect (`?matchId=<id>&since=<lastSeq>`)
 * - Exponential backoff with jitter and max retry interval
 * - Connection telemetry exposed for live UI status badge
 */
export function useMatchStream({
  matchId,
  initialLastSeq = 0,
  enabled = true,
  onBall,
  onCommentaryUpdate,
  onChat,
  onChatDeleted,
  onLeaderboardUpdate,
  onMatchStatus,
}) {
  const [status, setStatus] = useState('connecting'); // connecting | replaying | live | reconnecting | offline
  const [lastSeq, setLastSeq] = useState(initialLastSeq);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [replayedCount, setReplayedCount] = useState(0);
  const [nextRetryInSec, setNextRetryInSec] = useState(null);

  const lastSeqRef = useRef(initialLastSeq);
  const retryAttemptRef = useRef(0);
  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const countdownTimerRef = useRef(null);
  const unmountedRef = useRef(false);

  // Store latest callbacks in refs so WS doesn't reconnect on parent re-renders
  const handlersRef = useRef({
    onBall,
    onCommentaryUpdate,
    onChat,
    onChatDeleted,
    onLeaderboardUpdate,
    onMatchStatus,
  });
  handlersRef.current = {
    onBall,
    onCommentaryUpdate,
    onChat,
    onChatDeleted,
    onLeaderboardUpdate,
    onMatchStatus,
  };

  useEffect(() => {
    if (initialLastSeq > lastSeqRef.current) {
      lastSeqRef.current = initialLastSeq;
      setLastSeq(initialLastSeq);
    }
  }, [initialLastSeq]);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setNextRetryInSec(null);
  }, []);

  const syncSeq = useCallback((seq) => {
    const n = Number(seq) || 0;
    if (n === 0) {
      // Allow explicit reset back to 0 when admin resets match
      lastSeqRef.current = 0;
      setLastSeq(0);
      return;
    }
    if (n > lastSeqRef.current) {
      lastSeqRef.current = n;
      setLastSeq(n);
    }
  }, []);

  useEffect(() => {
    if (!enabled || !matchId) return;
    unmountedRef.current = false;

    const connect = () => {
      if (unmountedRef.current) return;
      clearTimers();

      const since = lastSeqRef.current;
      const url = getWsUrl(matchId, since);
      setStatus(retryAttemptRef.current > 0 ? 'reconnecting' : since > 0 ? 'replaying' : 'connecting');

      let ws;
      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) return;
        retryAttemptRef.current = 0;
        setRetryAttempt(0);
        setStatus('replaying');
      };

      ws.onmessage = (evt) => {
        if (unmountedRef.current) return;
        let msg;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }

        switch (msg.type) {
          case 'ball': {
            const seq = Number(msg.seq);
            // Client-side duplicate guard
            if (seq <= lastSeqRef.current) return;
            lastSeqRef.current = seq;
            setLastSeq(seq);
            handlersRef.current.onBall?.(msg);
            break;
          }
          case 'replay_complete': {
            setReplayedCount(Number(msg.replayedCount) || 0);
            if (Number(msg.lastSeq) > lastSeqRef.current) {
              lastSeqRef.current = Number(msg.lastSeq);
              setLastSeq(Number(msg.lastSeq));
            }
            setStatus('live');
            break;
          }
          case 'connected': {
            setStatus('live');
            break;
          }
          case 'commentary_update': {
            handlersRef.current.onCommentaryUpdate?.(msg);
            break;
          }
          case 'chat': {
            handlersRef.current.onChat?.(msg);
            break;
          }
          case 'chat_deleted': {
            handlersRef.current.onChatDeleted?.(msg);
            break;
          }
          case 'leaderboard_update': {
            handlersRef.current.onLeaderboardUpdate?.(msg);
            break;
          }
          case 'match_status': {
            if (msg.status === 'reset') {
              lastSeqRef.current = 0;
              setLastSeq(0);
            }
            handlersRef.current.onMatchStatus?.(msg);
            break;
          }
          default:
            break;
        }
      };

      ws.onerror = () => {
        // Error is followed by onclose which schedules reconnect
      };

      ws.onclose = () => {
        if (unmountedRef.current) return;
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (unmountedRef.current) return;
      clearTimers();
      const attempt = retryAttemptRef.current;
      const exponential = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, attempt));
      const jitter = Math.floor(Math.random() * 250);
      const delay = Math.min(MAX_BACKOFF_MS, exponential + jitter);
      retryAttemptRef.current = attempt + 1;
      setRetryAttempt(retryAttemptRef.current);
      setStatus('reconnecting');
      setNextRetryInSec(Math.ceil(delay / 1000));

      const targetTime = Date.now() + delay;
      countdownTimerRef.current = setInterval(() => {
        const left = Math.max(0, Math.ceil((targetTime - Date.now()) / 1000));
        setNextRetryInSec(left);
      }, 300);

      reconnectTimerRef.current = setTimeout(connect, delay);
    };

    connect();

    return () => {
      unmountedRef.current = true;
      clearTimers();
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [matchId, enabled, clearTimers]);

  const forceReconnect = useCallback(() => {
    retryAttemptRef.current = 0;
    if (wsRef.current) {
      wsRef.current.close();
    }
  }, []);

  return {
    status,
    lastSeq,
    retryAttempt,
    replayedCount,
    nextRetryInSec,
    syncSeq,
    forceReconnect,
  };
}
