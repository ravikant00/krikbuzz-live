import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchBallsSince } from '../api/matchApi.js';
import { WS_URL } from '../utils/constants.js';

const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 15_000;

/**
 * Maintains ONE native WebSocket connection per active match per browser page.
 * Features:
 * - Connection status: 'connecting' | 'live' | 'reconnecting' | 'offline'
 * - Exponential backoff reconnection with cap
 * - Persistent cursor tracking (`lastSeqRef` + sessionStorage fallback)
 * - Duplicate ball event rejection
 * - Sequence gap detection & recovery via GET /api/matches/:id/balls?since=
 * - Clean unmount teardown
 */
export function useWebSocket({ matchId, enabled = true, onEvent, onReconnect }) {
  const [status, setStatus] = useState(enabled ? 'connecting' : 'offline');
  const [lastSeq, setLastSeq] = useState(0);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  const wsRef = useRef(null);
  const lastSeqRef = useRef(0);
  const attemptRef = useRef(0);
  const retryTimerRef = useRef(null);
  const unmountedRef = useRef(false);
  const reconcilingRef = useRef(false);
  const hasConnectedOnceRef = useRef(false);
  const onEventRef = useRef(onEvent);
  const onReconnectRef = useRef(onReconnect);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  const setCursor = useCallback(
    (seq) => {
      if (Number.isInteger(seq) && seq > lastSeqRef.current) {
        lastSeqRef.current = seq;
        setLastSeq(seq);
        if (matchId) {
          try {
            sessionStorage.setItem(`kb_cursor_${matchId}`, String(seq));
          } catch {
            // ignore storage errors
          }
        }
      }
    },
    [matchId]
  );

  const reconcileGap = useCallback(
    async (fromSeq) => {
      if (!matchId || reconcilingRef.current) return;
      reconcilingRef.current = true;
      try {
        const missed = await fetchBallsSince(matchId, fromSeq);
        for (const ball of missed) {
          if (ball.seq > lastSeqRef.current) {
            setCursor(ball.seq);
            onEventRef.current?.(ball);
          }
        }
      } catch {
        // Next WS reconnect will replay cleanly
      } finally {
        reconcilingRef.current = false;
      }
    },
    [matchId, setCursor]
  );

  useEffect(() => {
    if (!enabled || !matchId) {
      return undefined;
    }

    unmountedRef.current = false;
    hasConnectedOnceRef.current = false;
    attemptRef.current = 0;
    lastSeqRef.current = 0;

    function connect() {
      if (unmountedRef.current) return;

      const since = lastSeqRef.current;
      const url = `${WS_URL}?matchId=${encodeURIComponent(matchId)}&since=${since}`;
      setStatus(hasConnectedOnceRef.current ? 'reconnecting' : 'connecting');

      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) {
          ws.close();
          return;
        }
        const wasReconnect = hasConnectedOnceRef.current;
        hasConnectedOnceRef.current = true;
        attemptRef.current = 0;
        setReconnectAttempt(0);
        setStatus('live');
        if (wasReconnect) {
          onReconnectRef.current?.();
        }
      };

      ws.onmessage = (event) => {
        let payload;
        try {
          payload = JSON.parse(event.data);
        } catch {
          return;
        }

        if (payload?.type === 'ball' && Number.isInteger(payload.seq)) {
          // Duplicate rejection
          if (payload.seq <= lastSeqRef.current) {
            return;
          }

          // Gap detection: reconcile missed deliveries before advancing cursor
          if (lastSeqRef.current > 0 && payload.seq > lastSeqRef.current + 1) {
            reconcileGap(lastSeqRef.current).finally(() => {
              if (payload.seq > lastSeqRef.current) {
                setCursor(payload.seq);
                onEventRef.current?.(payload);
              }
            });
            return;
          }

          setCursor(payload.seq);
          onEventRef.current?.(payload);
          return;
        }

        // Auxiliary real-time events (commentary, chat, leaderboard, prediction_result, etc.)
        onEventRef.current?.(payload);
      };

      ws.onclose = () => {
        if (unmountedRef.current) return;
        const nextAttempt = attemptRef.current + 1;
        attemptRef.current = nextAttempt;
        setReconnectAttempt(nextAttempt);
        setStatus('reconnecting');

        const delay = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (nextAttempt - 1));
        retryTimerRef.current = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onclose will trigger exponential backoff reconnect cleanly
      };
    }

    connect();

    return () => {
      unmountedRef.current = true;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.onmessage = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [matchId, enabled, reconcileGap, setCursor]);

  return {
    status: !enabled || !matchId ? 'offline' : status,
    lastSeq: !enabled || !matchId ? 0 : lastSeq,
    reconnectAttempt,
    seedCursor: setCursor,
  };
}
