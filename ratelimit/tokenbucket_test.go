package ratelimit

import (
	"context"
	"errors"
	"testing"
	"time"
)

// 10 tokens per second (one every 100ms), bucket capacity 5.
var tbRule = Rule{Algorithm: TokenBucket, Limit: 10, Window: time.Second, Burst: 5}

func TestTokenBucketBurstThenDeny(t *testing.T) {
	f := newFakeRedis(t)
	l := NewTokenBucket(f.rdb)

	for i := int64(0); i < 5; i++ {
		res := mustAllow(t, l, "k", tbRule, 1)
		if !res.Allowed || res.Remaining != 4-i || res.Limit != 5 || res.RetryAfter != 0 {
			t.Fatalf("request %d: got %+v", i, res)
		}
	}
	res := mustAllow(t, l, "k", tbRule, 1)
	if res.Allowed || res.Remaining != 0 {
		t.Fatalf("6th request should be denied, got %+v", res)
	}
	if res.RetryAfter != 100*time.Millisecond {
		t.Fatalf("RetryAfter = %s, want 100ms", res.RetryAfter)
	}
	if res.ResetAfter != 500*time.Millisecond {
		t.Fatalf("ResetAfter = %s, want 500ms", res.ResetAfter)
	}
}

func TestTokenBucketRefill(t *testing.T) {
	f := newFakeRedis(t)
	l := NewTokenBucket(f.rdb)
	for i := 0; i < 5; i++ {
		mustAllow(t, l, "k", tbRule, 1)
	}

	f.advance(99 * time.Millisecond)
	if res := mustAllow(t, l, "k", tbRule, 1); res.Allowed {
		t.Fatalf("allowed before a full token refilled: %+v", res)
	}
	f.advance(1 * time.Millisecond)
	if res := mustAllow(t, l, "k", tbRule, 1); !res.Allowed {
		t.Fatalf("denied after a token refilled: %+v", res)
	}

	f.advance(250 * time.Millisecond) // 2.5 tokens
	got := 0
	for i := 0; i < 5; i++ {
		if mustAllow(t, l, "k", tbRule, 1).Allowed {
			got++
		}
	}
	if got != 2 {
		t.Fatalf("allowed %d after 250ms, want 2", got)
	}
}

func TestTokenBucketCapsAtCapacity(t *testing.T) {
	f := newFakeRedis(t)
	l := NewTokenBucket(f.rdb)
	mustAllow(t, l, "k", tbRule, 1)
	f.advance(time.Hour)

	got := 0
	for i := 0; i < 20; i++ {
		if mustAllow(t, l, "k", tbRule, 1).Allowed {
			got++
		}
	}
	if got != 5 {
		t.Fatalf("allowed %d after idling, want capacity 5", got)
	}
}

func TestTokenBucketBurstDefaultsToLimit(t *testing.T) {
	f := newFakeRedis(t)
	l := NewTokenBucket(f.rdb)
	rule := Rule{Algorithm: TokenBucket, Limit: 3, Window: time.Minute}
	res := mustAllow(t, l, "k", rule, 1)
	if res.Limit != 3 || res.Remaining != 2 {
		t.Fatalf("got %+v, want Limit 3 Remaining 2", res)
	}
}

func TestTokenBucketCost(t *testing.T) {
	f := newFakeRedis(t)
	l := NewTokenBucket(f.rdb)

	if res := mustAllow(t, l, "k", tbRule, 3); !res.Allowed || res.Remaining != 2 {
		t.Fatalf("cost 3: got %+v", res)
	}
	res := mustAllow(t, l, "k", tbRule, 3)
	if res.Allowed || res.RetryAfter != 100*time.Millisecond {
		t.Fatalf("cost 3 with 2 tokens: got %+v, want denied with 100ms retry", res)
	}
	for _, n := range []int64{0, -1, 6} {
		if _, err := l.AllowN(context.Background(), "k", tbRule, n); !errors.Is(err, ErrInvalidCost) {
			t.Fatalf("n=%d: err = %v, want ErrInvalidCost", n, err)
		}
	}
}

func TestTokenBucketKeysAreIndependent(t *testing.T) {
	f := newFakeRedis(t)
	l := NewTokenBucket(f.rdb)
	for i := 0; i < 5; i++ {
		mustAllow(t, l, "a", tbRule, 1)
	}
	if mustAllow(t, l, "a", tbRule, 1).Allowed {
		t.Fatal("key a should be exhausted")
	}
	if !mustAllow(t, l, "b", tbRule, 1).Allowed {
		t.Fatal("key b should be unaffected by key a")
	}
}

func TestTokenBucketSetsTTL(t *testing.T) {
	f := newFakeRedis(t)
	l := NewTokenBucket(f.rdb, WithKeyPrefix("app"))
	mustAllow(t, l, "k", tbRule, 1)
	if ttl := f.m.TTL("app:tb:{k}"); ttl <= 0 || ttl > 2*time.Second {
		t.Fatalf("TTL = %s, want time-to-full plus 1s slack", ttl)
	}
}
