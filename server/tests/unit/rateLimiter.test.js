import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSlidingWindowLimiter } from '../../src/middleware/rateLimit.js';

describe('sliding window rate limiter', () => {
  it('allows up to 5 messages in 10 seconds and blocks the 6th', () => {
    const limiter = createSlidingWindowLimiter({
      windowMs: 10_000,
      maxRequests: 5,
      keyFn: () => 'user-1',
    });

    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) {
      assert.equal(limiter.check('user-1', t0 + i * 500).allowed, true);
    }
    const sixth = limiter.check('user-1', t0 + 3_000);
    assert.equal(sixth.allowed, false);
    assert.ok(sixth.retryAfterMs > 0);

    // After 10s window elapses, allowed again
    assert.equal(limiter.check('user-1', t0 + 10_500).allowed, true);
    limiter.reset();
  });
});
