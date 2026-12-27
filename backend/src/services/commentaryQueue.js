import { logger } from '../config/logger.js';
import { Ball } from '../models/Ball.js';
import { aiService as defaultAiService } from './ai.service.js';

/**
 * Bounded-concurrency asynchronous commentary queue.
 * Never blocks the ball-processing or WebSocket broadcast critical path.
 * Persists job state on the Ball document and recovers pending jobs on startup.
 */
export function createCommentaryQueue({
  concurrency = 2,
  maxAttempts = 3,
  aiService = defaultAiService,
  onCommentaryReady = () => {},
} = {}) {
  const queue = [];
  const queuedKeys = new Set();
  let activeCount = 0;
  let processedCount = 0;
  let fallbackCount = 0;
  let failedCount = 0;

  function makeKey(matchId, seq) {
    return `${matchId}:${seq}`;
  }

  function enqueue(ballDoc) {
    if (!ballDoc?.matchId || !Number.isInteger(ballDoc?.seq)) return false;
    const key = makeKey(ballDoc.matchId, ballDoc.seq);
    if (queuedKeys.has(key)) return false;

    queuedKeys.add(key);
    queue.push(ballDoc);
    drain();
    return true;
  }

  function drain() {
    while (activeCount < concurrency && queue.length > 0) {
      const ball = queue.shift();
      activeCount += 1;
      processJob(ball).finally(() => {
        activeCount -= 1;
        queuedKeys.delete(makeKey(ball.matchId, ball.seq));
        drain();
      });
    }
  }

  async function processJob(ball) {
    try {
      const result = await aiService.generateBallCommentary(ball);
      const attempts = (ball.commentaryAttempts || 0) + 1;

      await Ball.findOneAndUpdate(
        { matchId: ball.matchId, seq: ball.seq },
        {
          $set: {
            commentary: result.text,
            commentaryStatus: result.status,
            commentarySource: result.source,
            commentaryAttempts: attempts,
            commentaryLastError: result.error,
          },
        }
      );

      if (result.source === 'ai') processedCount += 1;
      else fallbackCount += 1;

      onCommentaryReady({
        type: 'commentary',
        matchId: ball.matchId,
        ballSeq: ball.seq,
        text: result.text,
        status: result.status,
        source: result.source,
      });
    } catch (err) {
      failedCount += 1;
      const attempts = (ball.commentaryAttempts || 0) + 1;
      logger.error('Commentary queue job failed', {
        matchId: ball.matchId,
        seq: ball.seq,
        attempts,
        error: err.message,
      });

      await Ball.findOneAndUpdate(
        { matchId: ball.matchId, seq: ball.seq },
        {
          $set: {
            commentaryStatus: attempts >= maxAttempts ? 'failed' : 'pending',
            commentaryAttempts: attempts,
            commentaryLastError: err.message,
          },
        }
      ).catch(() => {});
    }
  }

  async function recoverPending(limit = 50) {
    const pendingBalls = await Ball.find({ commentaryStatus: 'pending' })
      .sort({ createdAt: 1 })
      .limit(limit)
      .lean();

    for (const ball of pendingBalls) {
      enqueue(ball);
    }

    if (pendingBalls.length > 0) {
      logger.info('Recovered pending commentary jobs', { count: pendingBalls.length });
    }
    return pendingBalls.length;
  }

  function getStats() {
    return {
      queued: queue.length,
      active: activeCount,
      processedAI: processedCount,
      fallbackCount,
      failedCount,
    };
  }

  return { enqueue, recoverPending, getStats };
}
