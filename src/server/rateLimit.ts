import type { NextFunction, Response } from 'express';
import type { AuthRequest } from '../middleware/auth.ts';

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxEntries?: number;
  now?: () => number;
}

interface CounterEntry {
  count: number;
  resetAt: number;
}

export class SlidingWindowLimiter {
  private readonly store = new Map<string, CounterEntry>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options: RateLimiterOptions) {
    this.windowMs = Math.max(1000, options.windowMs);
    this.maxRequests = Math.max(1, options.maxRequests);
    this.maxEntries = Math.max(100, options.maxEntries ?? 10_000);
    this.now = options.now ?? (() => Date.now());
  }

  private prune(currentTime: number): void {
    for (const [k, entry] of this.store.entries()) {
      if (entry.resetAt <= currentTime) {
        this.store.delete(k);
      }
    }
    if (this.store.size >= this.maxEntries) {
      const overflow = this.store.size - this.maxEntries + 1;
      let removed = 0;
      for (const key of this.store.keys()) {
        this.store.delete(key);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  consume(key: string): RateLimitDecision {
    const currentTime = this.now();
    if (this.store.size >= this.maxEntries) {
      this.prune(currentTime);
    }

    const existing = this.store.get(key);
    if (!existing || existing.resetAt <= currentTime) {
      this.store.set(key, {
        count: 1,
        resetAt: currentTime + this.windowMs,
      });
      return {
        allowed: true,
        limit: this.maxRequests,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSec: 0,
      };
    }

    if (existing.count >= this.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - currentTime) / 1000));
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        retryAfterSec,
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSec: 0,
    };
  }

  size(): number {
    return this.store.size;
  }
}

export interface BruteForceGuardOptions {
  maxFailures: number;
  windowMs: number;
  lockoutMs: number;
  maxEntries?: number;
  now?: () => number;
}

interface FailureEntry {
  failures: number;
  windowExpiresAt: number;
  lockedUntil: number;
}

export class BruteForceGuard {
  private readonly store = new Map<string, FailureEntry>();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly lockoutMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options: BruteForceGuardOptions) {
    this.maxFailures = Math.max(1, options.maxFailures);
    this.windowMs = Math.max(1000, options.windowMs);
    this.lockoutMs = Math.max(1000, options.lockoutMs);
    this.maxEntries = Math.max(100, options.maxEntries ?? 5_000);
    this.now = options.now ?? (() => Date.now());
  }

  private prune(currentTime: number): void {
    for (const [k, entry] of this.store.entries()) {
      if (entry.lockedUntil <= currentTime && entry.windowExpiresAt <= currentTime) {
        this.store.delete(k);
      }
    }
    if (this.store.size >= this.maxEntries) {
      const overflow = this.store.size - this.maxEntries + 1;
      let removed = 0;
      for (const key of this.store.keys()) {
        this.store.delete(key);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  check(key: string): { blocked: boolean; retryAfterSec: number; remainingAttempts: number } {
    const currentTime = this.now();
    const entry = this.store.get(key);
    if (!entry) {
      return { blocked: false, retryAfterSec: 0, remainingAttempts: this.maxFailures };
    }
    if (entry.lockedUntil > currentTime) {
      return {
        blocked: true,
        retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - currentTime) / 1000)),
        remainingAttempts: 0,
      };
    }
    if (entry.windowExpiresAt <= currentTime) {
      this.store.delete(key);
      return { blocked: false, retryAfterSec: 0, remainingAttempts: this.maxFailures };
    }
    return {
      blocked: false,
      retryAfterSec: 0,
      remainingAttempts: Math.max(0, this.maxFailures - entry.failures),
    };
  }

  recordFailure(key: string): { locked: boolean; retryAfterSec: number; remainingAttempts: number } {
    const currentTime = this.now();
    if (this.store.size >= this.maxEntries) {
      this.prune(currentTime);
    }

    const existing = this.store.get(key);
    let failures = 1;
    let windowExpiresAt = currentTime + this.windowMs;
    if (existing && existing.windowExpiresAt > currentTime) {
      failures = existing.failures + 1;
      windowExpiresAt = existing.windowExpiresAt;
    }

    if (failures >= this.maxFailures) {
      const lockedUntil = currentTime + this.lockoutMs;
      this.store.set(key, { failures, windowExpiresAt, lockedUntil });
      return {
        locked: true,
        retryAfterSec: Math.max(1, Math.ceil(this.lockoutMs / 1000)),
        remainingAttempts: 0,
      };
    }

    this.store.set(key, { failures, windowExpiresAt, lockedUntil: 0 });
    return {
      locked: false,
      retryAfterSec: 0,
      remainingAttempts: Math.max(0, this.maxFailures - failures),
    };
  }

  reset(key: string): void {
    this.store.delete(key);
  }
}

export function getClientKey(req: AuthRequest, prefix: string): string {
  if (req.user?.uid) {
    return `${prefix}:uid:${req.user.uid}`;
  }
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return `${prefix}:ip:${ip}`;
}

export function createRateLimitMiddleware(options: {
  prefix: string;
  windowMs: number;
  maxRequests: number;
  message: string;
}) {
  const limiter = new SlidingWindowLimiter({
    windowMs: options.windowMs,
    maxRequests: options.maxRequests,
  });

  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const key = getClientKey(req, options.prefix);
    const decision = limiter.consume(key);
    res.setHeader('X-RateLimit-Limit', String(decision.limit));
    res.setHeader('X-RateLimit-Remaining', String(decision.remaining));

    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfterSec));
      res.status(429).json({
        error: `${options.message} Please wait ${decision.retryAfterSec}s and try again.`,
        retryAfterSec: decision.retryAfterSec,
      });
      return;
    }

    next();
  };
}
