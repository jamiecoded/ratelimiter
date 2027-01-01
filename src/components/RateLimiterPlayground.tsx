"use client";

import { Activity, Eye, RotateCcw, Send, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  RateLimitAlgorithm,
  RateLimitDecision,
} from "@/lib/ratelimiter/types";

interface ApiResponsePayload {
  ok: boolean;
  status?: number;
  latencyMs?: number;
  activeKeys: number;
  headers: Record<string, string>;
  decision: RateLimitDecision;
}

interface LogEntry {
  id: string;
  timestamp: string;
  status: number;
  allowed: boolean;
  algorithm: RateLimitAlgorithm;
  remaining: number;
  limit: number;
  latencyMs: number;
  retryAfterMs: number;
}

const ALGORITHMS: {
  id: RateLimitAlgorithm;
  label: string;
  hint: string;
}[] = [
  {
    id: "token-bucket",
    label: "Token Bucket",
    hint: "Continuous refill with burst capacity",
  },
  {
    id: "sliding-window",
    label: "Sliding Window",
    hint: "Exact rolling timestamp log",
  },
  {
    id: "fixed-window",
    label: "Fixed Window",
    hint: "Aligned interval counter reset",
  },
];

export function RateLimiterPlayground() {
  const [algorithm, setAlgorithm] =
    useState<RateLimitAlgorithm>("token-bucket");
  const [clientKey, setClientKey] = useState("demo:edge-gateway");
  const [limit, setLimit] = useState(8);
  const [windowSec, setWindowSec] = useState(10);
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<ApiResponsePayload | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const windowMs = windowSec * 1000;

  const peekState = useCallback(async () => {
    const params = new URLSearchParams({
      algorithm,
      key: clientKey || "demo:edge-gateway",
      limit: String(limit),
      windowMs: String(windowMs),
    });

    const response = await fetch(`/api/limit?${params.toString()}`, {
      cache: "no-store",
    });
    const data = (await response.json()) as ApiResponsePayload;
    setSnapshot(data);
  }, [algorithm, clientKey, limit, windowMs]);

  useEffect(() => {
    void peekState();
  }, [peekState]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(interval);
  }, []);

  const sendSingleRequest = useCallback(async () => {
    const started = performance.now();
    const response = await fetch("/api/limit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        algorithm,
        key: clientKey || "demo:edge-gateway",
        limit,
        windowMs,
        cost: 1,
      }),
    });

    const data = (await response.json()) as ApiResponsePayload;
    const roundTripMs = Number((performance.now() - started).toFixed(1));
    setSnapshot(data);

    setLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
        status: response.status,
        allowed: data.decision.allowed,
        algorithm: data.decision.algorithm,
        remaining: data.decision.remaining,
        limit: data.decision.limit,
        latencyMs: data.latencyMs ?? roundTripMs,
        retryAfterMs: data.decision.retryAfterMs,
      },
      ...prev.slice(0, 29),
    ]);
  }, [algorithm, clientKey, limit, windowMs]);

  const handleSingle = async () => {
    setBusy(true);
    try {
      await sendSingleRequest();
    } finally {
      setBusy(false);
    }
  };

  const handleBurst = async () => {
    setBusy(true);
    try {
      for (let i = 0; i < 5; i += 1) {
        await sendSingleRequest();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    try {
      const params = new URLSearchParams({
        key: clientKey || "demo:edge-gateway",
        algorithm,
      });
      await fetch(`/api/limit?${params.toString()}`, { method: "DELETE" });
      await peekState();
      setLogs([]);
    } finally {
      setBusy(false);
    }
  };

  const decision = snapshot?.decision;
  const remaining = decision?.remaining ?? limit;
  const capacityRatio = Math.max(0, Math.min(100, (remaining / limit) * 100));

  const resetSeconds = useMemo(() => {
    if (!decision) return 0;
    return Math.max(0, (decision.resetAt - nowMs) / 1000);
  }, [decision, nowMs]);

  const stats = useMemo(() => {
    const allowedCount = logs.filter((entry) => entry.allowed).length;
    const blockedCount = logs.length - allowedCount;
    return { allowedCount, blockedCount };
  }, [logs]);

  return (
    <section
      id="playground"
      className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20"
    >
      <div className="mb-10 flex flex-col justify-between gap-4 border-b border-zinc-900 pb-8 md:flex-row md:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
            01 / Live Playground
          </p>
          <h2 className="mt-2 text-2xl font-medium tracking-tight text-white sm:text-3xl">
            Test real <span className="font-mono text-zinc-400">429</span>{" "}
            throttling in real time.
          </h2>
        </div>
        <p className="max-w-md text-sm leading-relaxed text-zinc-400">
          Every click issues a real HTTP request to{" "}
          <code className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-xs text-zinc-200">
            POST /api/limit
          </code>{" "}
          and inspects the server&apos;s rate-limit headers.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Control Column */}
        <div className="flex flex-col justify-between rounded-2xl border border-zinc-900 bg-[#050505] p-6 lg:col-span-5">
          <div className="space-y-6">
            <div>
              <label className="mb-2.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                Algorithm
              </label>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-zinc-900 bg-black p-1">
                {ALGORITHMS.map((item) => {
                  const active = algorithm === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAlgorithm(item.id)}
                      className={`rounded-lg px-2.5 py-2 text-xs font-medium transition-all ${
                        active
                          ? "bg-white text-black shadow-sm"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                {ALGORITHMS.find((a) => a.id === algorithm)?.hint}
              </p>
            </div>

            <div>
              <label
                htmlFor="client-key-input"
                className="mb-2 block font-mono text-[11px] uppercase tracking-wider text-zinc-500"
              >
                Client Identifier Key
              </label>
              <input
                id="client-key-input"
                type="text"
                value={clientKey}
                onChange={(e) => setClientKey(e.target.value)}
                placeholder="demo:edge-gateway"
                className="w-full rounded-xl border border-zinc-800 bg-black px-3.5 py-2.5 font-mono text-xs text-zinc-100 outline-none transition-colors placeholder:text-zinc-600 focus:border-zinc-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="limit-range"
                    className="font-mono text-[11px] uppercase tracking-wider text-zinc-500"
                  >
                    Limit
                  </label>
                  <span className="font-mono text-xs text-white tabular-nums">
                    {limit} req
                  </span>
                </div>
                <input
                  id="limit-range"
                  type="range"
                  min={1}
                  max={25}
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-white"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="window-range"
                    className="font-mono text-[11px] uppercase tracking-wider text-zinc-500"
                  >
                    Window
                  </label>
                  <span className="font-mono text-xs text-white tabular-nums">
                    {windowSec}s
                  </span>
                </div>
                <input
                  id="window-range"
                  type="range"
                  min={2}
                  max={30}
                  value={windowSec}
                  onChange={(e) => setWindowSec(Number(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-white"
                />
              </div>
            </div>
          </div>

          <div className="mt-8 space-y-3 border-t border-zinc-900 pt-6">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleSingle}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black transition-opacity hover:bg-zinc-200 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Send Request
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleBurst}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:border-zinc-700 hover:bg-zinc-900 disabled:opacity-50"
              >
                <Zap className="h-3.5 w-3.5 text-zinc-400" />
                Burst ×5
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void peekState()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-900 bg-black px-3 py-2 text-xs text-zinc-400 transition-colors hover:border-zinc-800 hover:text-zinc-200"
              >
                <Eye className="h-3.5 w-3.5" />
                Peek State
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReset}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-900 bg-black px-3 py-2 text-xs text-zinc-400 transition-colors hover:border-zinc-800 hover:text-zinc-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Quota
              </button>
            </div>
          </div>
        </div>

        {/* Right Telemetry Column */}
        <div className="flex flex-col gap-6 lg:col-span-7">
          {/* Quota Meter + Headers */}
          <div className="rounded-2xl border border-zinc-900 bg-[#050505] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                  Remaining Quota
                </p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono text-4xl font-semibold tracking-tight text-white tabular-nums">
                    {remaining}
                  </span>
                  <span className="font-mono text-sm text-zinc-500 tabular-nums">
                    / {decision?.limit ?? limit}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-6 text-right">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                    Reset In
                  </p>
                  <p className="mt-1 font-mono text-sm text-zinc-200 tabular-nums">
                    {resetSeconds.toFixed(1)}s
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
                    Status
                  </p>
                  <span
                    className={`mt-1 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${
                      decision?.allowed ?? true
                        ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400"
                        : "border-rose-500/20 bg-rose-500/10 text-rose-400"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        decision?.allowed ?? true
                          ? "bg-emerald-400"
                          : "bg-rose-400"
                      }`}
                    />
                    {decision?.allowed ?? true ? "200 ALLOWED" : "429 LIMITED"}
                  </span>
                </div>
              </div>
            </div>

            {/* Quota progress bar */}
            <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-zinc-900">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  capacityRatio > 25
                    ? "bg-white"
                    : capacityRatio > 0
                      ? "bg-amber-400"
                      : "bg-rose-500"
                }`}
                style={{ width: `${capacityRatio}%` }}
              />
            </div>

            {/* Algorithm specific telemetry */}
            <div className="mt-5 grid grid-cols-3 gap-3 border-t border-zinc-900 pt-4 font-mono text-xs">
              <div>
                <span className="block text-[10px] uppercase text-zinc-500">
                  Consumed
                </span>
                <span className="mt-0.5 block text-zinc-200 tabular-nums">
                  {decision?.telemetry.consumed ?? 0}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase text-zinc-500">
                  {algorithm === "token-bucket" ? "Refill Rate" : "Window Size"}
                </span>
                <span className="mt-0.5 block text-zinc-200 tabular-nums">
                  {algorithm === "token-bucket"
                    ? `${decision?.telemetry.refillRatePerSec ?? (limit / windowSec).toFixed(2)}/s`
                    : `${windowSec}s`}
                </span>
              </div>
              <div>
                <span className="block text-[10px] uppercase text-zinc-500">
                  Session Hits
                </span>
                <span className="mt-0.5 block text-zinc-200 tabular-nums">
                  <span className="text-emerald-400">{stats.allowedCount}</span>
                  {" / "}
                  <span className="text-rose-400">{stats.blockedCount}</span>
                </span>
              </div>
            </div>

            {/* HTTP Response Headers */}
            <div className="mt-5 rounded-xl border border-zinc-900 bg-black p-4">
              <p className="mb-2.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                HTTP Response Headers
              </p>
              <div className="space-y-1.5 font-mono text-xs">
                {snapshot?.headers ? (
                  Object.entries(snapshot.headers).map(([headerKey, val]) => (
                    <div
                      key={headerKey}
                      className="flex items-center justify-between gap-4"
                    >
                      <span className="text-zinc-500">{headerKey}</span>
                      <span className="text-zinc-200">{val}</span>
                    </div>
                  ))
                ) : (
                  <p className="text-zinc-600">Waiting for inspection...</p>
                )}
              </div>
            </div>
          </div>

          {/* Live Event Log */}
          <div className="rounded-2xl border border-zinc-900 bg-[#050505] p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-3.5 w-3.5 text-zinc-500" />
                <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  Request Stream
                </span>
              </div>
              <span className="font-mono text-[11px] text-zinc-600">
                {logs.length} events
              </span>
            </div>

            <div
              data-lenis-prevent
              className="h-44 overflow-y-auto rounded-xl border border-zinc-900 bg-black p-2 font-mono text-xs"
            >
              {logs.length === 0 ? (
                <div className="flex h-full items-center justify-center text-zinc-600">
                  Send a request or trigger a burst to inspect live traffic.
                </div>
              ) : (
                <div className="space-y-1">
                  {logs.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between rounded-lg px-2.5 py-1.5 transition-colors hover:bg-zinc-950"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-zinc-600 tabular-nums">
                          {entry.timestamp}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            entry.allowed
                              ? "bg-emerald-500/10 text-emerald-400"
                              : "bg-rose-500/10 text-rose-400"
                          }`}
                        >
                          {entry.status}
                        </span>
                        <span className="text-zinc-300">{entry.algorithm}</span>
                      </div>
                      <div className="flex items-center gap-4 text-zinc-500 tabular-nums">
                        <span>
                          rem:{" "}
                          <strong className="font-normal text-zinc-200">
                            {entry.remaining}
                          </strong>
                          /{entry.limit}
                        </span>
                        <span className="w-14 text-right">
                          {entry.latencyMs}ms
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
