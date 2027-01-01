import { MemoryRateLimitStore } from "./store.ts";
import type {
  FixedWindowRecord,
  RateLimitConfig,
  RateLimitDecision,
  RateLimitStore,
  SlidingWindowRecord,
  TokenBucketRecord,
} from "./types.ts";

export interface RateLimiterOptions {
  store?: RateLimitStore;
  now?: () => number;
}

/**
 * Multi-algorithm API rate limiter supporting Token Bucket,
 * Sliding Window Log, and Fixed Window strategies.
 */
export class RateLimiter {
  private readonly store: RateLimitStore;
  private readonly now: () => number;

  constructor(options: RateLimiterOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.store = options.store ?? new MemoryRateLimitStore(this.now);
  }

  /**
   * Evaluates and optionally consumes quota for a given identifier.
   */
  consume(
    key: string,
    config: RateLimitConfig,
    cost = 1,
  ): RateLimitDecision {
    return this.evaluate(key, config, cost, true);
  }

  /**
   * Inspects current rate-limit state without consuming quota.
   */
  peek(key: string, config: RateLimitConfig): RateLimitDecision {
    return this.evaluate(key, config, 0, false);
  }

  reset(key: string, algorithm?: RateLimitConfig["algorithm"]): boolean {
    if (algorithm) {
      return this.store.delete(this.scopedKey(key, algorithm));
    }
    const deletedToken = this.store.delete(this.scopedKey(key, "token-bucket"));
    const deletedSliding = this.store.delete(
      this.scopedKey(key, "sliding-window"),
    );
    const deletedFixed = this.store.delete(this.scopedKey(key, "fixed-window"));
    return deletedToken || deletedSliding || deletedFixed;
  }

  clearAll(): void {
    this.store.clear();
  }

  activeKeyCount(): number {
    return this.store.size();
  }

  private scopedKey(key: string, algorithm: RateLimitConfig["algorithm"]): string {
    return `${algorithm}:${key}`;
  }

  private evaluate(
    key: string,
    config: RateLimitConfig,
    cost: number,
    commit: boolean,
  ): RateLimitDecision {
    const limit = Math.max(1, Math.floor(config.limit));
    const windowMs = Math.max(100, Math.floor(config.windowMs));
    const units = commit ? Math.max(1, Math.floor(cost)) : 0;
    const current = this.now();
    const namespacedKey = this.scopedKey(key, config.algorithm);

    switch (config.algorithm) {
      case "token-bucket":
        return this.evaluateTokenBucket(
          key,
          namespacedKey,
          limit,
          windowMs,
          config.refillRatePerSec,
          units,
          commit,
          current,
        );
      case "sliding-window":
        return this.evaluateSlidingWindow(
          key,
          namespacedKey,
          limit,
          windowMs,
          units,
          commit,
          current,
        );
      case "fixed-window":
        return this.evaluateFixedWindow(
          key,
          namespacedKey,
          limit,
          windowMs,
          units,
          commit,
          current,
        );
    }
  }

  private evaluateTokenBucket(
    rawKey: string,
    namespacedKey: string,
    limit: number,
    windowMs: number,
    customRefillRate: number | undefined,
    cost: number,
    commit: boolean,
    current: number,
  ): RateLimitDecision {
    const refillRatePerSec =
      customRefillRate && customRefillRate > 0
        ? customRefillRate
        : limit / (windowMs / 1000);

    const existing = this.store.get(namespacedKey);
    const record: TokenBucketRecord =
      existing && existing.kind === "token-bucket"
        ? { ...existing }
        : { kind: "token-bucket", tokens: limit, lastRefillAt: current };

    const elapsedSec = Math.max(0, (current - record.lastRefillAt) / 1000);
    const refilledTokens = Math.min(
      limit,
      record.tokens + elapsedSec * refillRatePerSec,
    );

    const allowed = cost === 0 ? refilledTokens >= 1 : refilledTokens >= cost;
    const nextTokens =
      commit && allowed ? refilledTokens - cost : refilledTokens;

    if (commit) {
      this.store.set(
        namespacedKey,
        {
          kind: "token-bucket",
          tokens: nextTokens,
          lastRefillAt: current,
        },
        Math.max(windowMs * 2, Math.ceil((limit / refillRatePerSec) * 1000) * 2),
      );
    }

    const deficit = Math.max(0, (cost === 0 ? 1 : cost) - nextTokens);
    const retryAfterMs = allowed
      ? 0
      : Math.ceil((deficit / refillRatePerSec) * 1000);
    const msUntilFull = Math.ceil(
      (Math.max(0, limit - nextTokens) / refillRatePerSec) * 1000,
    );

    return {
      allowed,
      algorithm: "token-bucket",
      key: rawKey,
      limit,
      remaining: Math.max(0, Math.floor(nextTokens)),
      resetAt: current + msUntilFull,
      retryAfterMs,
      telemetry: {
        consumed: Number((limit - nextTokens).toFixed(2)),
        windowMs,
        refillRatePerSec: Number(refillRatePerSec.toFixed(3)),
        tokensExact: Number(nextTokens.toFixed(3)),
      },
    };
  }

  private evaluateSlidingWindow(
    rawKey: string,
    namespacedKey: string,
    limit: number,
    windowMs: number,
    cost: number,
    commit: boolean,
    current: number,
  ): RateLimitDecision {
    const windowCutoff = current - windowMs;
    const existing = this.store.get(namespacedKey);
    const priorTimestamps =
      existing && existing.kind === "sliding-window" ? existing.timestamps : [];

    const active = priorTimestamps.filter((ts) => ts > windowCutoff);
    const allowed =
      cost === 0 ? active.length < limit : active.length + cost <= limit;

    const updated =
      commit && allowed
        ? [...active, ...Array.from({ length: cost }, () => current)]
        : active;

    if (commit) {
      const record: SlidingWindowRecord = {
        kind: "sliding-window",
        timestamps: updated,
      };
      this.store.set(namespacedKey, record, windowMs * 2);
    }

    const oldest = updated[0];
    const resetAt = oldest !== undefined ? oldest + windowMs : current + windowMs;
    const retryAfterMs = allowed
      ? 0
      : Math.max(1, (oldest ?? current) + windowMs - current);

    return {
      allowed,
      algorithm: "sliding-window",
      key: rawKey,
      limit,
      remaining: Math.max(0, limit - updated.length),
      resetAt,
      retryAfterMs,
      telemetry: {
        consumed: updated.length,
        windowMs,
        activeTimestamps: updated,
      },
    };
  }

  private evaluateFixedWindow(
    rawKey: string,
    namespacedKey: string,
    limit: number,
    windowMs: number,
    cost: number,
    commit: boolean,
    current: number,
  ): RateLimitDecision {
    const windowStart = Math.floor(current / windowMs) * windowMs;
    const windowEnd = windowStart + windowMs;

    const existing = this.store.get(namespacedKey);
    const currentCount =
      existing &&
      existing.kind === "fixed-window" &&
      existing.windowStart === windowStart
        ? existing.count
        : 0;

    const allowed =
      cost === 0 ? currentCount < limit : currentCount + cost <= limit;
    const nextCount = commit && allowed ? currentCount + cost : currentCount;

    if (commit) {
      const record: FixedWindowRecord = {
        kind: "fixed-window",
        windowStart,
        count: nextCount,
      };
      this.store.set(namespacedKey, record, windowMs * 2);
    }

    return {
      allowed,
      algorithm: "fixed-window",
      key: rawKey,
      limit,
      remaining: Math.max(0, limit - nextCount),
      resetAt: windowEnd,
      retryAfterMs: allowed ? 0 : Math.max(1, windowEnd - current),
      telemetry: {
        consumed: nextCount,
        windowMs,
        windowStart,
      },
    };
  }
}

/**
 * Formats standard RFC-aligned HTTP rate limit headers from a decision.
 */
export function buildRateLimitHeaders(
  decision: RateLimitDecision,
): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(decision.limit),
    "X-RateLimit-Remaining": String(decision.remaining),
    "X-RateLimit-Reset": String(Math.ceil(decision.resetAt / 1000)),
    "X-RateLimit-Algorithm": decision.algorithm,
  };

  if (!decision.allowed) {
    headers["Retry-After"] = String(
      Math.max(1, Math.ceil(decision.retryAfterMs / 1000)),
    );
  }

  return headers;
}
