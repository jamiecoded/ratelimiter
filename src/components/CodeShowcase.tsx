"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

const SNIPPETS = [
  {
    id: "middleware",
    label: "Route Wrapper",
    filename: "src/app/api/health/route.ts",
    code: `import { NextResponse } from "next/server";
import { withRateLimit } from "@/lib/ratelimiter";

export const GET = withRateLimit(
  async (_request, decision) => {
    return NextResponse.json({
      status: "healthy",
      remaining: decision.remaining,
    });
  },
  {
    algorithm: "sliding-window",
    limit: 10,
    windowMs: 10_000,
  },
);`,
  },
  {
    id: "engine",
    label: "Core Engine",
    filename: "direct-usage.ts",
    code: `import { RateLimiter, buildRateLimitHeaders } from "@/lib/ratelimiter";

const limiter = new RateLimiter();

const decision = limiter.consume("org:acme", {
  algorithm: "token-bucket",
  limit: 20,
  windowMs: 10_000,
});

const headers = buildRateLimitHeaders(decision);
if (!decision.allowed) {
  return new Response("Too Many Requests", { status: 429, headers });
}`,
  },
  {
    id: "curl",
    label: "cURL / HTTP",
    filename: "terminal",
    code: `curl -i -X POST http://localhost:3000/api/limit \\
  -H "Content-Type: application/json" \\
  -d '{
    "algorithm": "token-bucket",
    "key": "client:demo",
    "limit": 5,
    "windowMs": 10000
  }'`,
  },
] as const;

export function CodeShowcase() {
  const [activeTab, setActiveTab] = useState<(typeof SNIPPETS)[number]["id"]>(
    "middleware",
  );
  const [copied, setCopied] = useState(false);

  const current = SNIPPETS.find((item) => item.id === activeTab) ?? SNIPPETS[0];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(current.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <section
      id="middleware"
      className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20"
    >
      <div className="mb-10 flex flex-col justify-between gap-4 border-b border-zinc-900 pb-8 md:flex-row md:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
            03 / Integration
          </p>
          <h2 className="mt-2 text-2xl font-medium tracking-tight text-white sm:text-3xl">
            Drop-in middleware for any route.
          </h2>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-zinc-400">
          Zero external runtime dependencies. Wrap Next.js route handlers or
          invoke the deterministic engine directly.
        </p>
      </div>

      <div className="overflow-hidden rounded-2xl border border-zinc-900 bg-[#050505]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-900 px-4 py-3">
          <div className="flex items-center gap-1.5">
            {SNIPPETS.map((snippet) => {
              const active = snippet.id === activeTab;
              return (
                <button
                  key={snippet.id}
                  type="button"
                  onClick={() => setActiveTab(snippet.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-white text-black"
                      : "text-zinc-400 hover:bg-zinc-900 hover:text-white"
                  }`}
                >
                  {snippet.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden font-mono text-xs text-zinc-500 sm:inline">
              {current.filename}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-black px-2.5 py-1.5 font-mono text-[11px] text-zinc-300 transition-colors hover:border-zinc-700 hover:text-white"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-zinc-500" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        <pre className="overflow-x-auto bg-black p-6 font-mono text-xs leading-6 text-zinc-200">
          <code>{current.code}</code>
        </pre>
      </div>
    </section>
  );
}
