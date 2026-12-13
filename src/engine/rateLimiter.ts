export interface RateLimitDecision {
  allowed: boolean;
  strategy: 'TOKEN_BUCKET' | 'SLIDING_WINDOW_LOG';
  remaining: number;
  limit: number;
  retryAfterMs: number;
  bucketTokens: number;
  windowCount: number;
}

interface BucketState {
  tokens: number;
  lastRefillMs: number;
}

export class HybridRateLimiter {
  private buckets = new Map<string, BucketState>();
  private windowLogs = new Map<string, number[]>();

  readonly capacity: number;
  readonly refillPerSec: number;
  readonly windowMs: number;
  readonly windowMaxRequests: number;

  totalAllowed = 0;
  totalThrottled = 0;

  constructor(opts?: {
    capacity?: number;
    refillPerSec?: number;
    windowMs?: number;
    windowMaxRequests?: number;
  }) {
    this.capacity = opts?.capacity ?? 25;
    this.refillPerSec = opts?.refillPerSec ?? 10;
    this.windowMs = opts?.windowMs ?? 10_000;
    this.windowMaxRequests = opts?.windowMaxRequests ?? 30;
  }

  check(key: string, nowMs: number = Date.now()): RateLimitDecision {
    // 1. Token Bucket refill
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: this.capacity, lastRefillMs: nowMs };
      this.buckets.set(key, bucket);
    } else {
      const elapsedSec = Math.max(0, (nowMs - bucket.lastRefillMs) / 1000);
      bucket.tokens = Math.min(this.capacity, bucket.tokens + elapsedSec * this.refillPerSec);
      bucket.lastRefillMs = nowMs;
    }

    // 2. Sliding Window Log prune
    const cutoff = nowMs - this.windowMs;
    const log = (this.windowLogs.get(key) ?? []).filter((ts) => ts > cutoff);
    this.windowLogs.set(key, log);

    if (bucket.tokens < 1) {
      this.totalThrottled += 1;
      const retryAfterMs = Math.ceil(((1 - bucket.tokens) / this.refillPerSec) * 1000);
      return {
        allowed: false,
        strategy: 'TOKEN_BUCKET',
        remaining: 0,
        limit: this.capacity,
        retryAfterMs,
        bucketTokens: Number(bucket.tokens.toFixed(2)),
        windowCount: log.length,
      };
    }

    if (log.length >= this.windowMaxRequests) {
      this.totalThrottled += 1;
      const oldest = log[0] ?? nowMs;
      return {
        allowed: false,
        strategy: 'SLIDING_WINDOW_LOG',
        remaining: 0,
        limit: this.windowMaxRequests,
        retryAfterMs: Math.max(1, oldest + this.windowMs - nowMs),
        bucketTokens: Number(bucket.tokens.toFixed(2)),
        windowCount: log.length,
      };
    }

    bucket.tokens -= 1;
    log.push(nowMs);
    this.totalAllowed += 1;

    return {
      allowed: true,
      strategy: 'TOKEN_BUCKET',
      remaining: Math.min(Math.floor(bucket.tokens), this.windowMaxRequests - log.length),
      limit: this.windowMaxRequests,
      retryAfterMs: 0,
      bucketTokens: Number(bucket.tokens.toFixed(2)),
      windowCount: log.length,
    };
  }

  getStats() {
    return {
      activeKeys: this.buckets.size,
      totalAllowed: this.totalAllowed,
      totalThrottled: this.totalThrottled,
      capacity: this.capacity,
      refillPerSec: this.refillPerSec,
      windowMs: this.windowMs,
      windowMaxRequests: this.windowMaxRequests,
    };
  }
}
