import { logger } from '../config/logger.js';

const MAX_REPLAY_BUFFER = 500;
const MAX_NON_BALL_BUFFER = 200;

/**
 * Safe buffer-then-query replay with high-water mark and atomic transition to live mode.
 * Guarantees zero missed balls and zero out-of-order deliveries even when new balls
 * commit concurrently while historical balls are being queried from MongoDB.
 */
export async function executeSafeReplay({
  client,
  matchId,
  since,
  getHighWaterMark,
  getBallsRange,
  sendSerialized,
  onTransitionComplete,
}) {
  // Step 1: Client is already registered in replay mode before any await!
  client.mode = 'replay';
  client.lastSentBallSeq = since;

  try {
    // Step 2 & 3: Capture authoritative high-water mark from persisted DB state
    const highWaterMark = await getHighWaterMark(matchId);

    if (client.closed) return;

    // Step 4: Query all stored deliveries with since < seq <= highWaterMark in ascending order
    const historicalBalls =
      highWaterMark > since ? await getBallsRange(matchId, since, highWaterMark) : [];

    if (client.closed) return;

    // Step 5: Send historical ball events in strict ascending order
    for (const ball of historicalBalls) {
      if (client.closed) return;
      if (ball.seq <= client.lastSentBallSeq) continue;
      sendSerialized(client, JSON.stringify(ball));
      client.lastSentBallSeq = ball.seq;
    }

    // Step 6 & 7: Synchronously deduplicate & drain any live ball events buffered during query.
    // Because there is NO `await` inside this block, the transition to 'live' mode is atomic
    // on Node.js's single-threaded event loop — no event can slip between drain and switch!
    if (client.ballBuffer.length > 0) {
      const pending = client.ballBuffer.splice(0, client.ballBuffer.length);
      pending.sort((a, b) => a.seq - b.seq);
      for (const item of pending) {
        if (client.closed) return;
        if (item.seq <= client.lastSentBallSeq) continue;
        sendSerialized(client, item.serialized);
        client.lastSentBallSeq = item.seq;
      }
    }

    // Step 8: Atomically transition to normal live mode
    client.mode = 'live';

    // Flush any auxiliary events (commentary, chat, leaderboard, etc.) captured during replay
    if (client.auxBuffer.length > 0) {
      const auxPending = client.auxBuffer.splice(0, client.auxBuffer.length);
      for (const serialized of auxPending) {
        if (client.closed) return;
        sendSerialized(client, serialized);
      }
    }

    if (onTransitionComplete) {
      onTransitionComplete(client);
    }
  } catch (err) {
    logger.error('WebSocket replay failed', { matchId, since, error: err.message });
    if (!client.closed) {
      client.closed = true;
      try {
        client.socket.close(1011, 'Replay failed; please reconnect');
      } catch {
        client.socket.terminate();
      }
    }
  }
}

export function bufferBallEvent(client, seq, serialized) {
  if (client.ballBuffer.length >= MAX_REPLAY_BUFFER) {
    client.closed = true;
    try {
      client.socket.close(1011, 'Replay buffer overflow; please reconnect');
    } catch {
      client.socket.terminate();
    }
    return false;
  }
  client.ballBuffer.push({ seq, serialized });
  return true;
}

export function bufferAuxEvent(client, serialized) {
  if (client.auxBuffer.length >= MAX_NON_BALL_BUFFER) {
    // Drop oldest auxiliary event if replay takes unusually long (client can refresh REST)
    client.auxBuffer.shift();
  }
  client.auxBuffer.push(serialized);
}
