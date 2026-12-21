export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Exact sliding-window rate limiter (zero Redis command burn on free tier).
 * Guarantees strict contract compliance (e.g., 5 chat msgs / 10s, 6 Ask reqs / 60s).
 */
export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  consume(key: string, nowMs = Date.now()): RateLimitResult {
    const cutoff = nowMs - this.windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
      this.buckets.set(key, timestamps);
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        remaining: 0,
      };
    }

    timestamps.push(nowMs);
    this.buckets.set(key, timestamps);

    // Opportunistic pruning when map grows large
    if (this.buckets.size > 5000) {
      for (const [k, list] of this.buckets.entries()) {
        if (list.length === 0 || (list[list.length - 1] ?? 0) <= cutoff) {
          this.buckets.delete(k);
        }
      }
    }

    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: this.maxRequests - timestamps.length,
    };
  }
}
