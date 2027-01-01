import { buildRateLimitHeaders, RateLimiter } from "./engine.ts";
import type { RateLimitConfig, RateLimitDecision } from "./types.ts";

const globalForRateLimiter = globalThis as typeof globalThis & {
  __rateLimiterInstance?: RateLimiter;
};

export const sharedRateLimiter =
  globalForRateLimiter.__rateLimiterInstance ?? new RateLimiter();

if (process.env.NODE_ENV !== "production") {
  globalForRateLimiter.__rateLimiterInstance = sharedRateLimiter;
}

export function extractClientKey(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export interface MiddlewareOptions extends RateLimitConfig {
  limiter?: RateLimiter;
  keyGenerator?: (request: Request) => string;
}

/**
 * Wraps a Web/Next.js Route Handler with automatic rate limiting and
 * standard X-RateLimit-* response headers.
 */
export function withRateLimit(
  handler: (
    request: Request,
    decision: RateLimitDecision,
  ) => Promise<Response> | Response,
  options: MiddlewareOptions,
) {
  const limiter = options.limiter ?? sharedRateLimiter;

  return async (request: Request): Promise<Response> => {
    const key = options.keyGenerator
      ? options.keyGenerator(request)
      : extractClientKey(request);

    const decision = limiter.consume(key, {
      algorithm: options.algorithm,
      limit: options.limit,
      windowMs: options.windowMs,
      refillRatePerSec: options.refillRatePerSec,
    });

    const rateHeaders = buildRateLimitHeaders(decision);

    if (!decision.allowed) {
      return Response.json(
        {
          error: "Too Many Requests",
          code: "RATE_LIMIT_EXCEEDED",
          retryAfterMs: decision.retryAfterMs,
          decision,
        },
        {
          status: 429,
          headers: rateHeaders,
        },
      );
    }

    const response = await handler(request, decision);
    const mergedHeaders = new Headers(response.headers);
    for (const [headerName, headerValue] of Object.entries(rateHeaders)) {
      mergedHeaders.set(headerName, headerValue);
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: mergedHeaders,
    });
  };
}
