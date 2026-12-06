package ratelimit

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	"github.com/redis/go-redis/v9"
)

// fakeRedis is an in-process Redis whose clock the test controls. The Lua
// scripts read time with TIME, so advancing the clock drives refills and
// window rollovers deterministically.
type fakeRedis struct {
	m   *miniredis.Miniredis
	rdb *redis.Client
	now time.Time
}

func newFakeRedis(t *testing.T) *fakeRedis {
	t.Helper()
	m := miniredis.RunT(t)
	rdb := redis.NewClient(&redis.Options{Addr: m.Addr()})
	t.Cleanup(func() { rdb.Close() })
	f := &fakeRedis{m: m, rdb: rdb, now: time.UnixMilli(1_700_000_000_000).Truncate(time.Hour)}
	m.SetTime(f.now)
	return f
}

func (f *fakeRedis) advance(d time.Duration) {
	f.now = f.now.Add(d)
	f.m.SetTime(f.now)
}

// realRedis connects to the Redis at $REDIS_ADDR, or skips the test.
func realRedis(t testing.TB) *redis.Client {
	t.Helper()
	addr := os.Getenv("REDIS_ADDR")
	if addr == "" {
		t.Skip("REDIS_ADDR not set; skipping test that needs a real Redis")
	}
	rdb := redis.NewClient(&redis.Options{Addr: addr, PoolSize: 64})
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := rdb.Ping(ctx).Err(); err != nil {
		t.Fatalf("ping %s: %v", addr, err)
	}
	t.Cleanup(func() { rdb.Close() })
	return rdb
}

func mustAllow(t *testing.T, l Limiter, key string, rule Rule, n int64) Result {
	t.Helper()
	res, err := l.AllowN(context.Background(), key, rule, n)
	if err != nil {
		t.Fatalf("AllowN(%q, %d): %v", key, n, err)
	}
	return res
}
