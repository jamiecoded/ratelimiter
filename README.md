# ratelimiter

A minimal, modern sample API rate limiter built with **TypeScript**, **Next.js App Router**, **Tailwind CSS**, and **Lenis** smooth scrolling in a pure black theme.

## Features

- **Three deterministic algorithms** (`src/lib/ratelimiter`):
  - **Token Bucket** — continuous refill with configurable burst capacity
  - **Sliding Window Log** — exact rolling timestamp log with no boundary spikes
  - **Fixed Window** — O(1) epoch-aligned counter reset
- **Standard HTTP Rate-Limit Headers**:
  - `X-RateLimit-Limit`
  - `X-RateLimit-Remaining`
  - `X-RateLimit-Reset`
  - `X-RateLimit-Algorithm`
  - `Retry-After` (returned on `429 Too Many Requests`)
- **Live Interactive Playground**:
  - Switch algorithms, customize client keys, adjust request limits and windows, fire single or 5x burst requests, inspect HTTP response headers, and monitor live request latency.
- **Minimal Black UI + Lenis**:
  - Pure black `#000000` aesthetic with hairline borders and silky smooth scrolling via [`lenis`](https://github.com/darkroomengineering/lenis).

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## API Endpoints

- `POST /api/limit` — Consume quota (`{ algorithm, key, limit, windowMs, cost }`), returning `200` or `429` with `X-RateLimit-*` headers.
- `GET /api/limit` — Peek current quota state without consuming tokens.
- `DELETE /api/limit` — Reset quota for a specific key or clear all keys.
- `GET /api/health` — Sample route wrapped with `withRateLimit(...)` middleware (`10 req / 10s`).

## Tests & Build

```bash
npm test
npm run build
```
