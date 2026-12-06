package ratelimit

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

func TestEngineDispatchesByAlgorithm(t *testing.T) {
	f := newFakeRedis(t)
	e := NewEngine(f.rdb)
	ctx := context.Background()

	if _, err := e.Allow(ctx, "k", tbRule); err != nil {
		t.Fatal(err)
	}
	if _, err := e.Allow(ctx, "k", swRule); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"rl:tb:{k}", "rl:sw:{k}"} {
		if !f.m.Exists(key) {
			t.Fatalf("expected key %s", key)
		}
	}
}

func TestEngineErrors(t *testing.T) {
	f := newFakeRedis(t)
	e := NewEngine(f.rdb)
	ctx := context.Background()

	if _, err := e.Allow(ctx, "k", Rule{Algorithm: "leaky", Limit: 1, Window: time.Second}); !errors.Is(err, ErrUnknownAlgorithm) {
		t.Fatalf("err = %v, want ErrUnknownAlgorithm", err)
	}
	for _, r := range []Rule{
		{Algorithm: TokenBucket, Limit: 0, Window: time.Second},
		{Algorithm: TokenBucket, Limit: 1, Window: 0},
		{Algorithm: TokenBucket, Limit: 1, Window: 1500 * time.Microsecond},
		{Algorithm: SlidingWindowCounter, Limit: 1, Window: time.Second / 3},
		{Algorithm: TokenBucket, Limit: 1, Window: time.Second, Burst: -1},
	} {
		if _, err := e.Allow(ctx, "k", r); !errors.Is(err, ErrInvalidRule) {
			t.Fatalf("rule %+v: err = %v, want ErrInvalidRule", r, err)
		}
	}
}

type allowAll struct{}

func (allowAll) AllowN(context.Context, string, Rule, int64) (Result, error) {
	return Result{Allowed: true}, nil
}

func TestRegisterCustomAlgorithm(t *testing.T) {
	const custom Algorithm = "allow_all"
	Register(custom, func(redis.Scripter, ...Option) Limiter { return allowAll{} })
	t.Cleanup(func() {
		registryMu.Lock()
		delete(registry, custom)
		registryMu.Unlock()
	})

	f := newFakeRedis(t)
	res, err := NewEngine(f.rdb).Allow(context.Background(), "k", Rule{Algorithm: custom, Limit: 1, Window: time.Second})
	if err != nil || !res.Allowed {
		t.Fatalf("got %+v, %v", res, err)
	}
}
