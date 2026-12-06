package ratelimit

import (
	"context"
	"fmt"

	"github.com/redis/go-redis/v9"
)

// Engine routes each check to the strategy named by [Rule.Algorithm].
// It is safe for concurrent use.
type Engine struct {
	limiters map[Algorithm]Limiter
}

// NewEngine builds one limiter for every registered algorithm.
func NewEngine(rdb redis.Scripter, opts ...Option) *Engine {
	e := &Engine{limiters: make(map[Algorithm]Limiter)}
	for _, alg := range Algorithms() {
		l, _ := New(alg, rdb, opts...)
		e.limiters[alg] = l
	}
	return e
}

// Allow is shorthand for AllowN(ctx, key, rule, 1).
func (e *Engine) Allow(ctx context.Context, key string, rule Rule) (Result, error) {
	return e.AllowN(ctx, key, rule, 1)
}

// AllowN implements [Limiter].
func (e *Engine) AllowN(ctx context.Context, key string, rule Rule, n int64) (Result, error) {
	l, ok := e.limiters[rule.Algorithm]
	if !ok {
		return Result{}, fmt.Errorf("%w: %q", ErrUnknownAlgorithm, rule.Algorithm)
	}
	return l.AllowN(ctx, key, rule, n)
}
