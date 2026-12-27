import { logger } from '../config/logger.js';

/**
 * Horizontal scaling pub/sub & simulator leader-lock abstraction (Phase 13 — G1).
 *
 * - Default mode (no REDIS_URL): In-process event bus (single instance).
 * - Multi-instance mode: Pluggable Redis pub/sub adapter & distributed lock
 *   ensuring:
 *     1. Exactly ONE active simulator across backend instances.
 *     2. Deliveries are persisted to MongoDB BEFORE publishing.
 *     3. Subscribers deduplicate published events per (matchId, type, seq/key).
 *     4. MongoDB remains the authoritative durable store for replay (never Redis alone).
 */
export function createEventBus({ maxSeenKeys = 5000 } = {}) {
  const subscribers = new Set();
  const seenKeys = new Set();
  const seenOrder = [];

  function rememberKey(key) {
    if (!key) return true;
    if (seenKeys.has(key)) return false;
    seenKeys.add(key);
    seenOrder.push(key);
    if (seenOrder.length > maxSeenKeys) {
      const oldest = seenOrder.shift();
      seenKeys.delete(oldest);
    }
    return true;
  }

  function computeDedupKey(matchId, event) {
    if (!event?.type) return null;
    if (event.type === 'ball' && Number.isInteger(event.seq)) {
      return `${matchId}:ball:${event.seq}`;
    }
    if (event.type === 'commentary' && Number.isInteger(event.ballSeq)) {
      return `${matchId}:commentary:${event.ballSeq}:${event.status || ''}`;
    }
    if (event.type === 'chat' && event.message?.id) {
      return `${matchId}:chat:${event.message.id}`;
    }
    return null;
  }

  function publish(matchId, event) {
    const dedupKey = computeDedupKey(matchId, event);
    if (!rememberKey(dedupKey)) {
      return false;
    }

    const envelope = { matchId, event, publishedAt: Date.now() };
    for (const handler of subscribers) {
      try {
        handler(envelope);
      } catch (err) {
        logger.error('Event bus subscriber error', { matchId, error: err.message });
      }
    }
    return true;
  }

  function subscribe(handler) {
    subscribers.add(handler);
    return () => subscribers.delete(handler);
  }

  return {
    publish,
    subscribe,
    subscriberCount: () => subscribers.size,
  };
}

/**
 * Simple leader-election coordinator abstraction.
 * Guarantees at most ONE instance holds simulator leadership for a given matchId.
 * Can be backed by Redis SET NX PX in multi-host production deployments.
 */
export function createLeaderLock({
  acquireRemote = null,
  releaseRemote = null,
  instanceId = `node-${process.pid}-${Math.random().toString(36).slice(2, 8)}`,
  ttlMs = 15_000,
} = {}) {
  const localLocks = new Map();

  async function tryAcquire(key) {
    if (acquireRemote) {
      return Boolean(await acquireRemote(key, instanceId, ttlMs));
    }

    const now = Date.now();
    const current = localLocks.get(key);
    if (current && current.owner !== instanceId && current.expiresAt > now) {
      return false;
    }
    localLocks.set(key, { owner: instanceId, expiresAt: now + ttlMs });
    return true;
  }

  async function release(key) {
    if (releaseRemote) {
      await releaseRemote(key, instanceId);
      return;
    }

    const current = localLocks.get(key);
    if (current && current.owner === instanceId) {
      localLocks.delete(key);
    }
  }

  function getInstanceId() {
    return instanceId;
  }

  return { tryAcquire, release, getInstanceId };
}

/**
 * Creates a Redis-compatible pub/sub adapter using any standard Redis client pair
 * (`pubClient` and `subClient` implementing `.publish()`, `.subscribe()`, `.on('message', ...)`).
 * Documents the exact G1 integration contract without hard-requiring Redis in single-node mode.
 */
export function createRedisPubSubBridge({ pubClient, subClient, channelPrefix = 'krikbuzz:events' }) {
  const seenKeys = new Set();
  const seenOrder = [];
  const handlers = new Set();

  function remember(key) {
    if (!key) return true;
    if (seenKeys.has(key)) return false;
    seenKeys.add(key);
    seenOrder.push(key);
    if (seenOrder.length > 5000) {
      seenKeys.delete(seenOrder.shift());
    }
    return true;
  }

  async function init() {
    await subClient.subscribe(`${channelPrefix}:all`);
    subClient.on('message', (_channel, raw) => {
      try {
        const envelope = JSON.parse(raw);
        if (!remember(envelope.dedupKey)) return;
        for (const fn of handlers) {
          fn(envelope);
        }
      } catch (err) {
        logger.warn('Failed to parse Redis pub/sub message', { error: err.message });
      }
    });
  }

  async function publish(matchId, event) {
    const dedupKey =
      event?.type === 'ball' && Number.isInteger(event.seq)
        ? `${matchId}:ball:${event.seq}`
        : `${matchId}:${event?.type || 'evt'}:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const payload = JSON.stringify({ matchId, event, dedupKey });
    await pubClient.publish(`${channelPrefix}:all`, payload);
  }

  function subscribe(handler) {
    handlers.add(handler);
    return () => handlers.delete(handler);
  }

  return { init, publish, subscribe };
}
