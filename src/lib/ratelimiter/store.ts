import type { RateLimitRecord, RateLimitStore } from "./types.ts";

interface StoredEntry {
  record: RateLimitRecord;
  expiresAt: number;
}

/**
 * In-memory TTL-backed store for rate limiter buckets and windows.
 * Automatically evicts expired keys on access and periodically on write.
 */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly entries = new Map<string, StoredEntry>();
  private readonly now: () => number;
  private writesSinceSweep = 0;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  get(key: string): RateLimitRecord | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;

    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }

    return entry.record;
  }

  set(key: string, record: RateLimitRecord, ttlMs: number): void {
    const current = this.now();
    this.entries.set(key, {
      record,
      expiresAt: current + Math.max(1000, ttlMs),
    });

    this.writesSinceSweep += 1;
    if (this.writesSinceSweep >= 100) {
      this.sweep(current);
      this.writesSinceSweep = 0;
    }
  }

  delete(key: string): boolean {
    return this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  size(): number {
    this.sweep(this.now());
    return this.entries.size;
  }

  private sweep(current: number): void {
    for (const [key, entry] of this.entries.entries()) {
      if (entry.expiresAt <= current) {
        this.entries.delete(key);
      }
    }
  }
}
