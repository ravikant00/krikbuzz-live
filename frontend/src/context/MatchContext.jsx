import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  fetchBallsSince,
  fetchChatHistory,
  fetchLeaderboard,
  fetchMatch,
  fetchMyPredictions,
  fetchScorecard,
} from '../api/matchApi.js';
import { useWebSocket } from '../hooks/useWebSocket.js';
import { MAX_RENDERED_BALLS, formatBallLabel } from '../utils/constants.js';
import { useAuth } from './AuthContext.jsx';

const MatchContext = createContext(null);

export function MatchProvider({ matchId, children }) {
  const { isAuthenticated } = useAuth();
  const [match, setMatch] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [balls, setBalls] = useState([]); // newest first, bounded to MAX_RENDERED_BALLS
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [offlineScorecardMeta, setOfflineScorecardMeta] = useState(null);

  const cacheScorecardLocally = useCallback(
    (sc) => {
      if (!matchId || !sc) return;
      try {
        localStorage.setItem(
          `kb_offline_scorecard_${matchId}`,
          JSON.stringify({ scorecard: sc, cachedAt: new Date().toISOString() })
        );
        setOfflineScorecardMeta(null);
      } catch {
        // ignore storage quota errors
      }
    },
    [matchId]
  );

  const loadCachedScorecard = useCallback(() => {
    if (!matchId) return null;
    try {
      const raw = localStorage.getItem(`kb_offline_scorecard_${matchId}`);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }, [matchId]);

  const localLastSeqRef = useRef(0);
  const commentaryMapRef = useRef(new Map());

  const applyBallEvent = useCallback((ball) => {
    if (!ball || !Number.isInteger(ball.seq)) return;

    // Apply any commentary that raced ahead of this ball
    const queuedCommentary = commentaryMapRef.current.get(ball.seq);
    const mergedBall = queuedCommentary
      ? {
          ...ball,
          commentary: queuedCommentary.text,
          commentaryStatus: queuedCommentary.status,
          commentarySource: queuedCommentary.source,
        }
      : ball;
    if (queuedCommentary) {
      commentaryMapRef.current.delete(ball.seq);
    }

    setBalls((prev) => {
      if (prev.some((b) => b.seq === mergedBall.seq)) return prev;
      return [mergedBall, ...prev]
        .sort((a, b) => b.seq - a.seq)
        .slice(0, MAX_RENDERED_BALLS);
    });

    if (ball.seq > localLastSeqRef.current) {
      localLastSeqRef.current = ball.seq;

      // Update live scoreboard snapshot monotonically
      setMatch((prev) => {
        if (!prev) return prev;
        if (ball.seq <= (prev.lastSeq || 0)) return prev;

        const isNewInnings = ball.globalInnings && ball.globalInnings > prev.globalInnings;
        const nextRecent = isNewInnings
          ? [
              {
                seq: ball.seq,
                over: ball.over,
                ballInOver: ball.ballInOver,
                label: formatBallLabel(ball),
                totalRuns: ball.totalRuns,
                extraType: ball.extraType,
                isWicket: ball.isWicket,
                isLegal: ball.isLegal,
              },
            ]
          : [
              ...(prev.recentBalls || []),
              {
                seq: ball.seq,
                over: ball.over,
                ballInOver: ball.ballInOver,
                label: formatBallLabel(ball),
                totalRuns: ball.totalRuns,
                extraType: ball.extraType,
                isWicket: ball.isWicket,
                isLegal: ball.isLegal,
              },
            ].slice(-12);

        return {
          ...prev,
          ...(ball.liveState || {}),
          lastSeq: ball.seq,
          matchCycle: ball.matchCycle ?? prev.matchCycle,
          currentInnings: ball.innings ?? prev.currentInnings,
          globalInnings: ball.globalInnings ?? prev.globalInnings,
          runs: ball.score?.runs ?? prev.runs,
          wickets: ball.score?.wickets ?? prev.wickets,
          overs: ball.score?.overs ?? prev.overs,
          legalBalls: ball.score?.legalBalls ?? prev.legalBalls,
          runRate: ball.score?.runRate ?? prev.runRate,
          currentOver: ball.over ?? prev.currentOver,
          currentOverStarted: ball.liveState?.currentOverStarted ?? true,
          recentBalls: nextRecent,
        };
      });
    }
  }, []);

  const refreshAuxiliaryData = useCallback(async () => {
    if (!matchId) return;
    try {
      const [latestMatch, latestLeaderboard, latestChat, latestScorecard] = await Promise.all([
        fetchMatch(matchId),
        fetchLeaderboard(matchId),
        fetchChatHistory(matchId, 50),
        fetchScorecard(matchId),
      ]);

      // Prevent stale REST responses from overwriting newer live WS state!
      setMatch((prev) => {
        if (!prev || (latestMatch.lastSeq || 0) >= (prev.lastSeq || 0)) {
          return latestMatch;
        }
        return prev;
      });
      setLeaderboard(latestLeaderboard);
      setChatMessages(latestChat);
      setScorecard(latestScorecard);
      cacheScorecardLocally(latestScorecard);

      if (isAuthenticated) {
        const preds = await fetchMyPredictions(matchId).catch(() => []);
        setMyPredictions(preds);
      }
    } catch {
      // Transient refresh errors shouldn't break live WS view
    }
  }, [matchId, isAuthenticated, cacheScorecardLocally]);

  const handleWsEvent = useCallback(
    (evt) => {
      if (!evt?.type) return;

      switch (evt.type) {
        case 'ball':
          applyBallEvent(evt);
          // Fallback sync only if an older replay payload lacks embedded liveState
          if (!evt.liveState) {
            fetchMatch(matchId)
              .then((fresh) => {
                setMatch((prev) => {
                  if (!prev || (fresh.lastSeq || 0) >= (prev.lastSeq || 0)) return fresh;
                  return prev;
                });
              })
              .catch(() => {});
          }
          break;

        case 'commentary':
          setBalls((prev) => {
            const exists = prev.some((b) => b.seq === evt.ballSeq);
            if (!exists) {
              commentaryMapRef.current.set(evt.ballSeq, evt);
              return prev;
            }
            return prev.map((b) =>
              b.seq === evt.ballSeq
                ? {
                    ...b,
                    commentary: evt.text,
                    commentaryStatus: evt.status || 'completed',
                    commentarySource: evt.source || 'ai',
                  }
                : b
            );
          });
          break;

        case 'leaderboard':
          if (Array.isArray(evt.leaderboard)) {
            setLeaderboard(evt.leaderboard);
          }
          break;

        case 'prediction_result':
          setNotice({
            kind: 'prediction',
            text: `Over ${evt.over} settled (${evt.actualRuns} runs, bucket ${evt.actualBucket}). Leaderboard updated!`,
          });
          if (isAuthenticated) {
            fetchMyPredictions(matchId)
              .then(setMyPredictions)
              .catch(() => {});
          }
          break;

        case 'chat':
          if (evt.message?.id) {
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === evt.message.id)) return prev;
              return [...prev, evt.message].slice(-100);
            });
          }
          break;

        case 'innings_summary':
          setNotice({
            kind: 'innings',
            text: evt.result
              ? `Match complete: ${evt.result}`
              : `Innings ${evt.innings} complete: ${evt.battingTeam} ${evt.runs}/${evt.wickets} (${evt.overs} ov)`,
          });
          refreshAuxiliaryData();
          break;

        case 'match_cycle':
          setNotice({
            kind: 'cycle',
            text: `New demo match cycle #${evt.matchCycle} started!`,
          });
          refreshAuxiliaryData();
          break;

        default:
          break;
      }
    },
    [applyBallEvent, isAuthenticated, matchId, refreshAuxiliaryData]
  );

  const { status: wsStatus, lastSeq, reconnectAttempt, seedCursor } = useWebSocket({
    matchId,
    enabled: Boolean(matchId),
    onEvent: handleWsEvent,
    onReconnect: refreshAuxiliaryData,
  });

  // Initial load: fetch snapshot, history, leaderboard, chat, scorecard
  useEffect(() => {
    let active = true;
    localLastSeqRef.current = 0;
    commentaryMapRef.current.clear();

    async function loadInitial() {
      try {
        // Fetch match snapshot first so initial page load only downloads the latest window
        // (keeping GET /balls?since=0 completely untruncated for API contract & replay clients).
        const [matchData, lbData, chatData, scData] = await Promise.all([
          fetchMatch(matchId),
          fetchLeaderboard(matchId),
          fetchChatHistory(matchId, 50),
          fetchScorecard(matchId),
        ]);

        const initialSince = Math.max(0, (matchData.lastSeq || 0) - MAX_RENDERED_BALLS);
        const recentHistory = await fetchBallsSince(matchId, initialSince);

        if (!active) return;

        setError('');
        // Reconcile REST snapshot safely with any WS balls that arrived during fetch
        setMatch((prev) => {
          if (!prev || (matchData.lastSeq || 0) >= (prev.lastSeq || 0)) {
            return matchData;
          }
          return prev;
        });

        const sortedDesc = [...recentHistory]
          .sort((a, b) => b.seq - a.seq)
          .slice(0, MAX_RENDERED_BALLS);
        setBalls((prev) => {
          const map = new Map();
          for (const b of sortedDesc) map.set(b.seq, b);
          for (const b of prev) map.set(b.seq, b);
          return Array.from(map.values())
            .sort((a, b) => b.seq - a.seq)
            .slice(0, MAX_RENDERED_BALLS);
        });

        const maxSeq = Math.max(
          matchData.lastSeq || 0,
          sortedDesc[0]?.seq || 0,
          localLastSeqRef.current
        );
        localLastSeqRef.current = maxSeq;
        seedCursor(maxSeq);

        setLeaderboard(lbData);
        setChatMessages(chatData);
        setScorecard(scData);
        cacheScorecardLocally(scData);
      } catch (err) {
        if (!active) return;
        const cached = loadCachedScorecard();
        if (cached?.scorecard) {
          setScorecard(cached.scorecard);
          setOfflineScorecardMeta({ cachedAt: cached.cachedAt });
        }
        setError(err.message || 'Failed to load match data.');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadInitial();

    return () => {
      active = false;
    };
  }, [matchId, seedCursor, cacheScorecardLocally, loadCachedScorecard]);

  useEffect(() => {
    if (!isAuthenticated || !matchId) {
      return;
    }
    let active = true;
    fetchMyPredictions(matchId)
      .then((preds) => {
        if (active) setMyPredictions(preds);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, matchId]);

  const addLocalPrediction = useCallback((prediction) => {
    setMyPredictions((prev) => [prediction, ...prev.filter((p) => p.id !== prediction.id)]);
  }, []);

  const addLocalChatMessage = useCallback((message) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === message.id)) return prev;
      return [...prev, message].slice(-100);
    });
  }, []);

  return (
    <MatchContext.Provider
      value={{
        matchId,
        match,
        scorecard,
        balls,
        leaderboard,
        myPredictions: isAuthenticated ? myPredictions : [],
        chatMessages,
        loading,
        error,
        notice,
        dismissNotice: () => setNotice(null),
        offlineScorecardMeta,
        wsStatus,
        lastSeq,
        reconnectAttempt,
        refreshAll: refreshAuxiliaryData,
        refreshScorecard: () =>
          fetchScorecard(matchId)
            .then((sc) => {
              setScorecard(sc);
              cacheScorecardLocally(sc);
            })
            .catch(() => {
              const cached = loadCachedScorecard();
              if (cached?.scorecard) {
                setScorecard(cached.scorecard);
                setOfflineScorecardMeta({ cachedAt: cached.cachedAt });
              }
            }),
        addLocalPrediction,
        addLocalChatMessage,
      }}
    >
      {children}
    </MatchContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMatchContext() {
  const ctx = useContext(MatchContext);
  if (!ctx) throw new Error('useMatchContext must be used inside MatchProvider');
  return ctx;
}
