import { AppError } from '../utils/AppError.js';

/**
 * In-memory sliding-window rate limiter (per key).
 * Default used for chat: max 5 messages per 10 seconds per user.
 */
export function createSlidingWindowLimiter({ windowMs, maxRequests, keyFn, message }) {
  const buckets = new Map();

  // Periodic cleanup to avoid unbounded memory growth
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }, Math.max(windowMs * 3, 30000));
  cleanupTimer.unref?.();

  function check(key, now = Date.now()) {
    const existing = buckets.get(key) || [];
    const recent = existing.filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      const retryAfterMs = Math.max(0, windowMs - (now - recent[0]));
      buckets.set(key, recent);
      return { allowed: false, remaining: 0, retryAfterMs };
    }
    recent.push(now);
    buckets.set(key, recent);
    return { allowed: true, remaining: maxRequests - recent.length, retryAfterMs: 0 };
  }

  function middleware(req, res, next) {
    const key = keyFn(req);
    const result = check(key);
    if (!result.allowed) {
      const retrySeconds = Math.ceil(result.retryAfterMs / 1000);
      res.setHeader('Retry-After', String(retrySeconds));
      return next(
        new AppError(
          429,
          message || `Rate limit exceeded. Try again in ${retrySeconds}s.`,
          { retryAfterSeconds: retrySeconds }
        )
      );
    }
    return next();
  }

  function reset(key) {
    if (key) buckets.delete(key);
    else buckets.clear();
  }

  return { check, middleware, reset };
}

export const chatRateLimiter = createSlidingWindowLimiter({
  windowMs: 10_000,
  maxRequests: 5,
  keyFn: (req) => `chat:${req.user?.id || req.ip}:${req.params.id || 'global'}`,
  message: 'Slow down! Maximum 5 chat messages allowed every 10 seconds.',
});

export const authRateLimiter = createSlidingWindowLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyFn: (req) => `auth:${req.ip}`,
  message: 'Too many authentication attempts. Please wait a minute.',
});

export const askRateLimiter = createSlidingWindowLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyFn: (req) => `ask:${req.user?.id || req.ip}`,
  message: 'Too many AI questions right now. Please wait a moment.',
});
