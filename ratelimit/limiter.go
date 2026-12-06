// Package ratelimit implements distributed rate limiting backed by Redis.
//
// Each algorithm is a strategy that implements [Limiter] and runs as a single
// atomic Lua script, so concurrent requests across many servers never race.
// [Engine] picks the strategy per request from [Rule.Algorithm], which lets
// callers switch algorithms through configuration.
package ratelimit

import (
	"context"
	"errors"
	"fmt"
	"time"
)

// Algorithm names a rate-limiting strategy.
type Algorithm string

const (
	// TokenBucket allows bursts up to the bucket capacity and refills at a steady rate.
	TokenBucket Algorithm = "token_bucket"
	// SlidingWindowCounter gives close-to-exact per-window limits with two counters per key.
	SlidingWindowCounter Algorithm = "sliding_window"
)

var (
	ErrInvalidRule      = errors.New("ratelimit: invalid rule")
	ErrInvalidCost      = errors.New("ratelimit: invalid cost")
	ErrUnknownAlgorithm = errors.New("ratelimit: unknown algorithm")
	ErrUnexpectedReply  = errors.New("ratelimit: unexpected reply from redis")
)

// Rule allows Limit requests per Window.
//
// For TokenBucket, tokens refill continuously at Limit/Window and Burst sets the
// bucket capacity (defaults to Limit). SlidingWindowCounter ignores Burst.
type Rule struct {
	Algorithm Algorithm
	Limit     int64
	Window    time.Duration
	Burst     int64
}

// Validate reports whether the rule can be enforced.
func (r Rule) Validate() error {
	switch {
	case r.Limit <= 0:
		return fmt.Errorf("%w: limit must be positive, got %d", ErrInvalidRule, r.Limit)
	case r.Window < time.Millisecond:
		return fmt.Errorf("%w: window must be at least 1ms, got %s", ErrInvalidRule, r.Window)
	case r.Window%time.Millisecond != 0:
		return fmt.Errorf("%w: window must be a whole number of milliseconds, got %s", ErrInvalidRule, r.Window)
	case r.Burst < 0:
		return fmt.Errorf("%w: burst must not be negative, got %d", ErrInvalidRule, r.Burst)
	}
	return nil
}

// Result is the outcome of a rate-limit check.
type Result struct {
	Allowed bool
	// Limit is the maximum number of requests the key can make at once.
	Limit int64
	// Remaining is how many more requests the key can make right now.
	Remaining int64
	// RetryAfter is how long to wait before retrying. Zero when Allowed.
	RetryAfter time.Duration
	// ResetAfter is when the limit replenishes: a full bucket for TokenBucket,
	// the end of the current window for SlidingWindowCounter.
	ResetAfter time.Duration
}

// Limiter is a rate-limiting strategy.
type Limiter interface {
	// AllowN reports whether n requests for key are allowed under rule and,
	// if so, records them.
	AllowN(ctx context.Context, key string, rule Rule, n int64) (Result, error)
}

// Option configures a limiter.
type Option func(*options)

type options struct {
	prefix string
}

// WithKeyPrefix sets the prefix for Redis keys. The default is "rl".
func WithKeyPrefix(prefix string) Option {
	return func(o *options) { o.prefix = prefix }
}

func buildOptions(opts []Option) options {
	o := options{prefix: "rl"}
	for _, opt := range opts {
		opt(&o)
	}
	return o
}
