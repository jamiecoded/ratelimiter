export type RateLimitAlgorithm =
  | "token-bucket"
  | "sliding-window"
  | "fixed-window";

export interface RateLimitConfig {
  /** Algorithm used to evaluate incoming requests. */
  algorithm: RateLimitAlgorithm;
  /** Maximum requests (or tokens) permitted per window/capacity. */
  limit: number;
  /** Window duration in milliseconds. */
  windowMs: number;
  /** Optional custom tokens/sec refill rate for token-bucket. Defaults to limit / (windowMs / 1000). */
  refillRatePerSec?: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  algorithm: RateLimitAlgorithm;
  key: string;
  limit: number;
  remaining: number;
  /** Epoch timestamp (ms) when the quota fully or next resets. */
  resetAt: number;
  /** Milliseconds until the next request will be allowed (0 if allowed). */
  retryAfterMs: number;
  /** Algorithm-specific telemetry useful for inspection and UI visualization. */
  telemetry: {
    consumed: number;
    windowMs: number;
    refillRatePerSec?: number;
    tokensExact?: number;
    activeTimestamps?: number[];
    windowStart?: number;
  };
}

export interface TokenBucketRecord {
  kind: "token-bucket";
  tokens: number;
  lastRefillAt: number;
}

export interface SlidingWindowRecord {
  kind: "sliding-window";
  timestamps: number[];
}

export interface FixedWindowRecord {
  kind: "fixed-window";
  windowStart: number;
  count: number;
}

export type RateLimitRecord =
  | TokenBucketRecord
  | SlidingWindowRecord
  | FixedWindowRecord;

export interface RateLimitStore {
  get(key: string): RateLimitRecord | undefined;
  set(key: string, record: RateLimitRecord, ttlMs: number): void;
  delete(key: string): boolean;
  clear(): void;
  size(): number;
}
