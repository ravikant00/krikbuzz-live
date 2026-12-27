import { rateLimit } from 'express-rate-limit';

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

export const askLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: 'Too many questions submitted. Please wait a moment and try again.' },
});

/**
 * Atomic single-instance rolling window limiter for chat messages.
 * Allows `maxAttempts` within any rolling `windowMs` per authenticated user ID.
 * Synchronous check+push guarantees atomicity under concurrent Node.js requests.
 */
export function createRollingWindowLimiter({
  maxAttempts = 5,
  windowMs = 10_000,
  now = () => Date.now(),
} = {}) {
  const buckets = new Map();

  function consume(key) {
    const currentTime = now();
    const cutoff = currentTime - windowMs;
    const timestamps = buckets.get(key) || [];
    const active = timestamps.filter((ts) => ts > cutoff);

    if (active.length >= maxAttempts) {
      buckets.set(key, active);
      const retryAfterMs = Math.max(0, active[0] + windowMs - currentTime);
      return { allowed: false, retryAfterMs, remaining: 0 };
    }

    active.push(currentTime);
    buckets.set(key, active);
    return {
      allowed: true,
      retryAfterMs: 0,
      remaining: Math.max(0, maxAttempts - active.length),
    };
  }

  function reset(key) {
    if (key) {
      buckets.delete(key);
    } else {
      buckets.clear();
    }
  }

  function cleanup() {
    const cutoff = now() - windowMs;
    for (const [key, timestamps] of buckets.entries()) {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, active);
      }
    }
  }

  function middleware(req, res, next) {
    const key = req.user?.id || req.ip || 'anonymous';
    const result = consume(key);
    res.setHeader('X-RateLimit-Limit', String(maxAttempts));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));

    if (!result.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        error: `Rate limit exceeded. Maximum ${maxAttempts} messages per ${Math.round(windowMs / 1000)} seconds.`,
        retryAfterMs: result.retryAfterMs,
      });
    }
    return next();
  }

  return { consume, reset, cleanup, middleware };
}

export const chatRateLimiter = createRollingWindowLimiter({
  maxAttempts: 5,
  windowMs: 10_000,
});
