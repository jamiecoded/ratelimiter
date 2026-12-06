# ratelimiter

Distributed rate limiting for Go, backed by Redis. Work in progress: step 1 of 9 (core algorithm engine).

## Algorithms

| `algorithm` | Behaviour | Redis state per key |
|---|---|---|
| `token_bucket` | Bursts up to `Burst` (default `Limit`), refills at `Limit / Window` | 1 hash: `tokens`, `ts` |
| `sliding_window` | Approximates a true sliding window by weighting the previous window's count | 1 hash: `start`, `cur`, `prev`, `win` |

Each algorithm is one Lua script (`ratelimit/scripts/`) that reads the clock with Redis `TIME` and does the read, check and write atomically. Every script touches a single hash-tagged key, so it works on Redis Cluster.

## Usage

```go
rdb := redis.NewClient(&redis.Options{Addr: "localhost:6379"})
engine := ratelimit.NewEngine(rdb)

rule := ratelimit.Rule{Algorithm: ratelimit.TokenBucket, Limit: 100, Window: time.Minute, Burst: 20}
res, err := engine.Allow(ctx, "user:42", rule)
// res.Allowed, res.Limit, res.Remaining, res.RetryAfter, res.ResetAfter
```

Add your own strategy with `ratelimit.Register("my_algo", factory)`.

## Development

```sh
make test       # unit tests with an in-process Redis and a controllable clock
make redis-up   # start Redis in Docker
make test-all   # also runs the concurrency test against real Redis
make bench
```

Requires Go 1.23 and Redis 5 or later.
