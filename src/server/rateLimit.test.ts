import assert from 'node:assert/strict';
import test from 'node:test';
import { BruteForceGuard, SlidingWindowLimiter } from './rateLimit.ts';

test('SlidingWindowLimiter allows requests up to maxRequests and blocks excess with retryAfterSec', () => {
  let clock = 1_000_000;
  const limiter = new SlidingWindowLimiter({
    windowMs: 60_000,
    maxRequests: 3,
    now: () => clock,
  });

  const d1 = limiter.consume('assistant:uid:u1');
  const d2 = limiter.consume('assistant:uid:u1');
  const d3 = limiter.consume('assistant:uid:u1');
  const d4 = limiter.consume('assistant:uid:u1');

  assert.equal(d1.allowed, true);
  assert.equal(d1.remaining, 2);
  assert.equal(d2.allowed, true);
  assert.equal(d2.remaining, 1);
  assert.equal(d3.allowed, true);
  assert.equal(d3.remaining, 0);
  assert.equal(d4.allowed, false);
  assert.equal(d4.remaining, 0);
  assert.equal(d4.retryAfterSec, 60);

  // Another user is unaffected
  const other = limiter.consume('assistant:uid:u2');
  assert.equal(other.allowed, true);

  // After window expires, u1 can make requests again
  clock += 60_001;
  const afterReset = limiter.consume('assistant:uid:u1');
  assert.equal(afterReset.allowed, true);
  assert.equal(afterReset.remaining, 2);
});

test('SlidingWindowLimiter enforces maxEntries memory bound', () => {
  let clock = 10_000;
  const limiter = new SlidingWindowLimiter({
    windowMs: 60_000,
    maxRequests: 5,
    maxEntries: 100,
    now: () => clock,
  });

  for (let i = 0; i < 150; i += 1) {
    limiter.consume(`k:${i}`);
  }
  assert.ok(limiter.size() <= 100);
});

test('BruteForceGuard locks out after maxFailures, unlocks after lockoutMs, and resets on success', () => {
  let clock = 5_000_000;
  const guard = new BruteForceGuard({
    maxFailures: 5,
    windowMs: 15 * 60_000,
    lockoutMs: 15 * 60_000,
    now: () => clock,
  });

  const key = 'unlock:uid:founder1';
  assert.equal(guard.check(key).blocked, false);
  assert.equal(guard.check(key).remainingAttempts, 5);

  for (let i = 1; i <= 4; i += 1) {
    const res = guard.recordFailure(key);
    assert.equal(res.locked, false);
    assert.equal(res.remainingAttempts, 5 - i);
  }

  // 5th failure triggers 15-minute lockout
  const fifth = guard.recordFailure(key);
  assert.equal(fifth.locked, true);
  assert.equal(fifth.retryAfterSec, 900);

  const blockedCheck = guard.check(key);
  assert.equal(blockedCheck.blocked, true);
  assert.equal(blockedCheck.retryAfterSec, 900);

  // Halfway through lockout, still blocked
  clock += 5 * 60_000;
  const midCheck = guard.check(key);
  assert.equal(midCheck.blocked, true);
  assert.equal(midCheck.retryAfterSec, 600);

  // After lockout expires, unlocked again
  clock += 10 * 60_000 + 1;
  assert.equal(guard.check(key).blocked, false);

  // Partial failures cleared immediately on reset (successful unlock)
  guard.recordFailure(key);
  guard.recordFailure(key);
  assert.equal(guard.check(key).remainingAttempts, 3);
  guard.reset(key);
  assert.equal(guard.check(key).remainingAttempts, 5);
});
