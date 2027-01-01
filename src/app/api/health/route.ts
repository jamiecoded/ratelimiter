import { NextResponse } from "next/server";
import { withRateLimit } from "@/lib/ratelimiter";

export const GET = withRateLimit(
  async (_request, decision) => {
    return NextResponse.json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      quota: {
        algorithm: decision.algorithm,
        limit: decision.limit,
        remaining: decision.remaining,
        resetAt: decision.resetAt,
      },
    });
  },
  {
    algorithm: "sliding-window",
    limit: 10,
    windowMs: 10_000,
  },
);
