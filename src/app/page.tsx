"use client";

import { ArrowDown, ArrowUp, Layers, ShieldCheck, Timer } from "lucide-react";
import { CodeShowcase } from "@/components/CodeShowcase";
import { Navbar } from "@/components/Navbar";
import { RateLimiterPlayground } from "@/components/RateLimiterPlayground";
import { useSmoothScroll } from "@/components/SmoothScroll";

const ALGORITHM_CARDS = [
  {
    name: "Token Bucket",
    complexity: "O(1) time · O(1) space",
    icon: ZapIcon,
    summary:
      "Refills tokens continuously over elapsed time up to a maximum burst capacity. Ideal for APIs that allow brief traffic spikes while preserving steady throughput.",
    bestFor: "Public REST & GraphQL APIs",
  },
  {
    name: "Sliding Window Log",
    complexity: "O(k) prune · Exact boundary",
    icon: Layers,
    summary:
      "Tracks exact request timestamps inside a rolling interval so boundary spikes cannot double your effective limit between adjacent buckets.",
    bestFor: "Auth endpoints & strict quotas",
  },
  {
    name: "Fixed Window",
    complexity: "O(1) time · O(1) space",
    icon: Timer,
    summary:
      "Divides time into aligned epochs and increments an atomic counter per bucket. Extremely lightweight with predictable reset boundaries.",
    bestFor: "High-volume telemetry & webhooks",
  },
];

function ZapIcon({ className }: { className?: string }) {
  return <ShieldCheck className={className} />;
}

const HEADER_SPEC = [
  {
    name: "X-RateLimit-Limit",
    example: "10",
    description: "Maximum requests permitted for the active policy window.",
  },
  {
    name: "X-RateLimit-Remaining",
    example: "7",
    description: "Remaining requests or whole tokens available right now.",
  },
  {
    name: "X-RateLimit-Reset",
    example: "1798824231",
    description: "Unix epoch timestamp (seconds) when capacity resets or refills.",
  },
  {
    name: "X-RateLimit-Algorithm",
    example: "token-bucket",
    description: "Strategy used to evaluate the current decision.",
  },
  {
    name: "Retry-After",
    example: "2",
    description:
      "Seconds to wait before retrying; returned exclusively on HTTP 429.",
  },
];

export default function HomePage() {
  const { scrollTo } = useSmoothScroll();

  return (
    <div className="relative min-h-screen bg-black text-zinc-100">
      {/* Subtle monochrome radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(255,255,255,0.08),transparent)]"
      />

      <Navbar />

      <main>
        {/* Hero */}
        <section className="relative mx-auto max-w-6xl px-6 pb-20 pt-24 sm:pt-32">
          <div className="max-w-3xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 font-mono text-[11px] text-zinc-400">
              <span className="h-1.5 w-1.5 rounded-full bg-white" />
              Sample API Rate Limiter · TypeScript + Next.js
            </div>

            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-6xl sm:leading-[1.06]">
              Precision rate limiting for modern APIs.
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-zinc-400 sm:text-lg">
              A minimal, deterministic rate-limiter engine featuring Token
              Bucket, Sliding Window, and Fixed Window policies with standard{" "}
              <span className="font-mono text-zinc-200">X-RateLimit-*</span>{" "}
              headers.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => scrollTo("#playground")}
                className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-xs font-semibold tracking-wide text-black transition-colors hover:bg-zinc-200"
              >
                Open Live Playground
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => scrollTo("#middleware")}
                className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-black px-6 py-3 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:text-white"
              >
                View SDK Usage
              </button>
            </div>
          </div>

          {/* Minimal telemetry strip */}
          <div className="mt-20 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-zinc-900 bg-zinc-900 sm:grid-cols-4">
            {[
              { label: "Algorithms", value: "3 Strategies" },
              { label: "Runtime Deps", value: "0 External" },
              { label: "Reject Status", value: "HTTP 429" },
              { label: "Health Endpoint", value: "/api/health" },
            ].map((item) => (
              <div key={item.label} className="bg-black px-6 py-5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                  {item.label}
                </p>
                <p className="mt-1.5 font-mono text-sm font-medium text-white">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Live Interactive Playground */}
        <RateLimiterPlayground />

        {/* Algorithms */}
        <section
          id="algorithms"
          className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20"
        >
          <div className="mb-10 flex flex-col justify-between gap-4 border-b border-zinc-900 pb-8 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
                02 / Strategies
              </p>
              <h2 className="mt-2 text-2xl font-medium tracking-tight text-white sm:text-3xl">
                Three deterministic throttling models.
              </h2>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-zinc-400">
              Switch policies per endpoint without changing response contracts
              or client retry logic.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {ALGORITHM_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <article
                  key={card.name}
                  className="flex flex-col justify-between rounded-2xl border border-zinc-900 bg-[#050505] p-6 transition-colors hover:border-zinc-800"
                >
                  <div>
                    <div className="mb-5 flex items-center justify-between">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-black text-zinc-200">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="font-mono text-[11px] text-zinc-500">
                        {card.complexity}
                      </span>
                    </div>
                    <h3 className="text-lg font-medium text-white">
                      {card.name}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
                      {card.summary}
                    </p>
                  </div>

                  <div className="mt-6 border-t border-zinc-900 pt-4">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                      Best for
                    </span>
                    <p className="mt-1 text-xs text-zinc-300">{card.bestFor}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* SDK & Middleware Showcase */}
        <CodeShowcase />

        {/* HTTP Headers Reference */}
        <section
          id="headers"
          className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20"
        >
          <div className="mb-10 flex flex-col justify-between gap-4 border-b border-zinc-900 pb-8 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
                04 / HTTP Contract
              </p>
              <h2 className="mt-2 text-2xl font-medium tracking-tight text-white sm:text-3xl">
                Predictable rate-limit headers.
              </h2>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-zinc-400">
              Every response exposes machine-readable quota state so clients
              back off gracefully before hitting limits.
            </p>
          </div>

          <div className="divide-y divide-zinc-900 overflow-hidden rounded-2xl border border-zinc-900 bg-[#050505]">
            {HEADER_SPEC.map((header) => (
              <div
                key={header.name}
                className="grid gap-3 px-6 py-4 sm:grid-cols-12 sm:items-center"
              >
                <div className="sm:col-span-4">
                  <code className="font-mono text-xs text-white">
                    {header.name}
                  </code>
                </div>
                <div className="sm:col-span-2">
                  <code className="rounded bg-black px-2 py-1 font-mono text-[11px] text-zinc-400">
                    {header.example}
                  </code>
                </div>
                <p className="text-xs leading-relaxed text-zinc-400 sm:col-span-6">
                  {header.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-900 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 sm:flex-row">
          <p className="font-mono text-xs text-zinc-500">
            ratelimit.ts · Minimal API Rate Limiter
          </p>
          <div className="flex items-center gap-6">
            <a
              href="https://github.com/jamiecoded/ratelimiter"
              target="_blank"
              rel="noreferrer"
              className="font-mono text-xs text-zinc-400 transition-colors hover:text-white"
            >
              github.com/jamiecoded/ratelimiter
            </a>
            <button
              type="button"
              onClick={() => scrollTo(0)}
              className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-400 transition-colors hover:text-white"
            >
              Top
              <ArrowUp className="h-3 w-3" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
