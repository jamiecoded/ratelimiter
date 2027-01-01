import assert from "node:assert/strict";
import test from "node:test";
import {
  RateLimiter,
  MemoryRateLimitStore,
  buildRateLimitHeaders,
  withRateLimit,
} from "../src/lib/ratelimiter/index.ts";

test("token-bucket allows bursts up to limit and refills smoothly over time", () => {
  let clock = 1_000_000;
  const limiter = new RateLimiter({ now: () => clock });
  const config = {
    algorithm: "token-bucket" as const,
    limit: 5,
    windowMs: 5_000, // 1 token/sec
  };

  for (let i = 0; i < 5; i += 1) {
    const decision = limiter.consume("user:1", config);
    assert.equal(decision.allowed, true);
    assert.equal(decision.remaining, 4 - i);
  }

  const blocked = limiter.consume("user:1", config);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfterMs, 1000);

  // Peek does not mutate state
  const peeked = limiter.peek("user:1", config);
  assert.equal(peeked.allowed, false);

  // Advance 2.5 seconds -> 2.5 tokens refilled
  clock += 2_500;
  const afterRefill = limiter.consume("user:1", config);
  assert.equal(afterRefill.allowed, true);
  assert.equal(afterRefill.remaining, 1);
});

test("sliding-window enforces exact rolling window and expires oldest entries", () => {
  let clock = 50_000;
  const limiter = new RateLimiter({ now: () => clock });
  const config = {
    algorithm: "sliding-window" as const,
    limit: 3,
    windowMs: 1_000,
  };

  assert.equal(limiter.consume("ip:1", config).allowed, true);
  clock += 200;
  assert.equal(limiter.consume("ip:1", config).allowed, true);
  clock += 200;
  assert.equal(limiter.consume("ip:1", config).allowed, true);

  const blocked = limiter.consume("ip:1", config);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfterMs, 600);

  // Advance past the first request timestamp (50_000 + 1_000 = 51_000)
  clock = 51_001;
  const allowedAgain = limiter.consume("ip:1", config);
  assert.equal(allowedAgain.allowed, true);
  assert.equal(allowedAgain.remaining, 0);
});

test("fixed-window resets cleanly at window boundary", () => {
  let clock = 10_200; // inside [10_000, 15_000)
  const limiter = new RateLimiter({ now: () => clock });
  const config = {
    algorithm: "fixed-window" as const,
    limit: 2,
    windowMs: 5_000,
  };

  assert.equal(limiter.consume("api-key", config).remaining, 1);
  assert.equal(limiter.consume("api-key", config).remaining, 0);

  const rejected = limiter.consume("api-key", config);
  assert.equal(rejected.allowed, false);
  assert.equal(rejected.retryAfterMs, 4_800);

  clock = 15_000;
  const nextWindow = limiter.consume("api-key", config);
  assert.equal(nextWindow.allowed, true);
  assert.equal(nextWindow.remaining, 1);
});

test("MemoryRateLimitStore evicts expired entries", () => {
  let clock = 1_000;
  const store = new MemoryRateLimitStore(() => clock);
  store.set(
    "k1",
    { kind: "fixed-window", windowStart: 1000, count: 1 },
    1_500,
  );
  assert.equal(store.size(), 1);
  assert.ok(store.get("k1"));

  clock += 1_501;
  assert.equal(store.get("k1"), undefined);
  assert.equal(store.size(), 0);
});

test("buildRateLimitHeaders and withRateLimit attach standard HTTP headers", async () => {
  let clock = 2_000;
  const limiter = new RateLimiter({ now: () => clock });
  const handler = withRateLimit(
    () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    {
      limiter,
      algorithm: "fixed-window",
      limit: 1,
      windowMs: 5_000,
      keyGenerator: () => "test-client",
    },
  );

  const first = await handler(new Request("http://localhost/api/health"));
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("X-RateLimit-Limit"), "1");
  assert.equal(first.headers.get("X-RateLimit-Remaining"), "0");
  assert.equal(first.headers.get("Retry-After"), null);

  const second = await handler(new Request("http://localhost/api/health"));
  assert.equal(second.status, 429);
  assert.equal(second.headers.get("X-RateLimit-Remaining"), "0");
  assert.ok(Number(second.headers.get("Retry-After")) >= 1);

  const headers = buildRateLimitHeaders({
    allowed: false,
    algorithm: "token-bucket",
    key: "x",
    limit: 10,
    remaining: 0,
    resetAt: 10_000,
    retryAfterMs: 1_500,
    telemetry: { consumed: 10, windowMs: 10_000 },
  });
  assert.equal(headers["Retry-After"], "2");
});
