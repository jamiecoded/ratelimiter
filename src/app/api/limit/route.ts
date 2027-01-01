import { NextResponse } from "next/server";
import {
  buildRateLimitHeaders,
  extractClientKey,
  sharedRateLimiter,
  type RateLimitAlgorithm,
} from "@/lib/ratelimiter";

const ALLOWED_ALGORITHMS = new Set<RateLimitAlgorithm>([
  "token-bucket",
  "sliding-window",
  "fixed-window",
]);

function sanitizeAlgorithm(value: unknown): RateLimitAlgorithm {
  if (typeof value === "string" && ALLOWED_ALGORITHMS.has(value as RateLimitAlgorithm)) {
    return value as RateLimitAlgorithm;
  }
  return "token-bucket";
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function sanitizeKey(value: unknown, request: Request): string {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim().slice(0, 64);
  }
  return `client:${extractClientKey(request)}`;
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let body: Record<string, unknown> = {};

  try {
    const parsed = await request.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = {};
  }

  const algorithm = sanitizeAlgorithm(body.algorithm);
  const limit = clampInt(body.limit, 10, 1, 100);
  const windowMs = clampInt(body.windowMs, 10_000, 1_000, 120_000);
  const cost = clampInt(body.cost, 1, 1, 20);
  const key = sanitizeKey(body.key, request);

  const refillRatePerSec =
    typeof body.refillRatePerSec === "number" &&
    Number.isFinite(body.refillRatePerSec) &&
    body.refillRatePerSec > 0
      ? Math.min(100, body.refillRatePerSec)
      : undefined;

  const decision = sharedRateLimiter.consume(
    key,
    {
      algorithm,
      limit,
      windowMs,
      refillRatePerSec,
    },
    cost,
  );

  const headers = buildRateLimitHeaders(decision);
  const latencyMs = Number((performance.now() - startedAt).toFixed(3));

  return NextResponse.json(
    {
      ok: decision.allowed,
      status: decision.allowed ? 200 : 429,
      latencyMs,
      activeKeys: sharedRateLimiter.activeKeyCount(),
      headers,
      decision,
    },
    {
      status: decision.allowed ? 200 : 429,
      headers,
    },
  );
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const algorithm = sanitizeAlgorithm(url.searchParams.get("algorithm"));
  const limit = clampInt(Number(url.searchParams.get("limit")), 10, 1, 100);
  const windowMs = clampInt(
    Number(url.searchParams.get("windowMs")),
    10_000,
    1_000,
    120_000,
  );
  const key = sanitizeKey(url.searchParams.get("key"), request);

  const decision = sharedRateLimiter.peek(key, {
    algorithm,
    limit,
    windowMs,
  });

  const headers = buildRateLimitHeaders(decision);

  return NextResponse.json(
    {
      ok: decision.allowed,
      activeKeys: sharedRateLimiter.activeKeyCount(),
      headers,
      decision,
    },
    {
      status: 200,
      headers,
    },
  );
}

export async function DELETE(request: Request) {
  const url = new URL(request.url);
  const rawKey = url.searchParams.get("key");
  const rawAlgorithm = url.searchParams.get("algorithm");

  if (!rawKey) {
    sharedRateLimiter.clearAll();
    return NextResponse.json({
      reset: "all",
      activeKeys: sharedRateLimiter.activeKeyCount(),
    });
  }

  const algorithm = rawAlgorithm ? sanitizeAlgorithm(rawAlgorithm) : undefined;
  const removed = sharedRateLimiter.reset(rawKey.trim().slice(0, 64), algorithm);

  return NextResponse.json({
    reset: rawKey,
    algorithm: algorithm ?? "all",
    removed,
    activeKeys: sharedRateLimiter.activeKeyCount(),
  });
}
