package ratelimit

import (
	"context"
	"errors"
	"testing"
	"time"
)

var swRule = Rule{Algorithm: SlidingWindowCounter, Limit: 10, Window: time.Second}

func TestSlidingWindowLimitThenDeny(t *testing.T) {
	f := newFakeRedis(t)
	l := NewSlidingWindow(f.rdb)

	for i := int64(0); i < 10; i++ {
		res := mustAllow(t, l, "k", swRule, 1)
		if !res.Allowed || res.Remaining != 9-i || res.Limit != 10 {
			t.Fatalf("request %d: got %+v", i, res)
		}
	}
	res := mustAllow(t, l, "k", swRule, 1)
	if res.Allowed || res.Remaining != 0 {
		t.Fatalf("11th request should be denied, got %+v", res)
	}
	// Next window starts at 1s, where 10 * 0.9 + 1 <= 10 first holds at 1.1s.
	if res.RetryAfter != 1100*time.Millisecond {
		t.Fatalf("RetryAfter = %s, want 1.1s", res.RetryAfter)
	}
	if res.ResetAfter != time.Second {
		t.Fatalf("ResetAfter = %s, want 1s", res.ResetAfter)
	}
}

func TestSlidingWindowWeightsPreviousWindow(t *testing.T) {
	f := newFakeRedis(t)
	l := NewSlidingWindow(f.rdb)
	for i := 0; i < 10; i++ {
		mustAllow(t, l, "k", swRule, 1)
	}

	// Halfway through the next window, half of the previous 10 still count.
	f.advance(1500 * time.Millisecond)
	got := 0
	var last Result
	for i := 0; i < 10; i++ {
		last = mustAllow(t, l, "k", swRule, 1)
		if last.Allowed {
			got++
		}
	}
	if got != 5 {
		t.Fatalf("allowed %d halfway into next window, want 5", got)
	}
	// 10 * 0.4 + 5 + 1 <= 10 first holds 100ms later.
	if last.RetryAfter != 100*time.Millisecond {
		t.Fatalf("RetryAfter = %s, want 100ms", last.RetryAfter)
	}
	if last.ResetAfter != 500*time.Millisecond {
		t.Fatalf("ResetAfter = %s, want 500ms", last.ResetAfter)
	}
}

func TestSlidingWindowForgetsOldWindows(t *testing.T) {
	f := newFakeRedis(t)
	l := NewSlidingWindow(f.rdb)
	for i := 0; i < 10; i++ {
		mustAllow(t, l, "k", swRule, 1)
	}
	f.advance(2 * time.Second)
	for i := 0; i < 10; i++ {
		if !mustAllow(t, l, "k", swRule, 1).Allowed {
			t.Fatalf("request %d denied two windows later", i)
		}
	}
}

func TestSlidingWindowCostAndKeys(t *testing.T) {
	f := newFakeRedis(t)
	l := NewSlidingWindow(f.rdb)

	if res := mustAllow(t, l, "a", swRule, 10); !res.Allowed || res.Remaining != 0 {
		t.Fatalf("cost 10: got %+v", res)
	}
	if mustAllow(t, l, "a", swRule, 1).Allowed {
		t.Fatal("key a should be exhausted")
	}
	if !mustAllow(t, l, "b", swRule, 1).Allowed {
		t.Fatal("key b should be unaffected by key a")
	}
	for _, n := range []int64{0, 11} {
		if _, err := l.AllowN(context.Background(), "a", swRule, n); !errors.Is(err, ErrInvalidCost) {
			t.Fatalf("n=%d: err = %v, want ErrInvalidCost", n, err)
		}
	}
}

func TestSlidingWindowSetsTTL(t *testing.T) {
	f := newFakeRedis(t)
	l := NewSlidingWindow(f.rdb)
	mustAllow(t, l, "k", swRule, 1)
	if ttl := f.m.TTL("rl:sw:{k}"); ttl != 2*time.Second {
		t.Fatalf("TTL = %s, want 2 windows", ttl)
	}
}

// Whenever a request is denied, waiting RetryAfter must be enough to succeed.
func TestRetryAfterIsSufficient(t *testing.T) {
	for _, rule := range []Rule{tbRule, swRule, {Algorithm: SlidingWindowCounter, Limit: 7, Window: 3 * time.Second}} {
		t.Run(string(rule.Algorithm), func(t *testing.T) {
			f := newFakeRedis(t)
			l, err := New(rule.Algorithm, f.rdb)
			if err != nil {
				t.Fatal(err)
			}
			steps := []time.Duration{0, 0, 37 * time.Millisecond, 0, 210 * time.Millisecond, 0, 0, 990 * time.Millisecond}
			denials := 0
			for i := 0; i < 400; i++ {
				f.advance(steps[i%len(steps)])
				res := mustAllow(t, l, "k", rule, 1)
				if res.Allowed {
					continue
				}
				denials++
				if res.RetryAfter <= 0 {
					t.Fatalf("denied with RetryAfter %s", res.RetryAfter)
				}
				f.advance(res.RetryAfter)
				if res := mustAllow(t, l, "k", rule, 1); !res.Allowed {
					t.Fatalf("still denied after waiting RetryAfter: %+v", res)
				}
			}
			if denials == 0 {
				t.Fatal("test never hit the limit")
			}
		})
	}
}

// Changing a key's window (e.g. on config reload) must keep the requests it
// already made instead of handing out a fresh quota at the next rollover.
func TestSlidingWindowKeepsCountWhenWindowChanges(t *testing.T) {
	f := newFakeRedis(t)
	l := NewSlidingWindow(f.rdb)
	perSecond := Rule{Algorithm: SlidingWindowCounter, Limit: 10, Window: time.Second}
	perMinute := Rule{Algorithm: SlidingWindowCounter, Limit: 10, Window: time.Minute}

	f.advance(30500 * time.Millisecond)
	for i := 0; i < 10; i++ {
		mustAllow(t, l, "k", perSecond, 1)
	}
	if mustAllow(t, l, "k", perMinute, 1).Allowed {
		t.Fatal("allowed right after switching to a longer window")
	}
	// Just past the next minute boundary, the 10 earlier requests still weigh ~9.98.
	f.advance(29600 * time.Millisecond)
	if res := mustAllow(t, l, "k", perMinute, 1); res.Allowed {
		t.Fatalf("allowed after the minute rolled over: %+v", res)
	}
}
