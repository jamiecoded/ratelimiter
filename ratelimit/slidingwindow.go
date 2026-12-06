package ratelimit

import (
	"context"
	"fmt"

	"github.com/redis/go-redis/v9"
)

// SlidingWindowLimiter implements the sliding window counter algorithm in Redis.
type SlidingWindowLimiter struct {
	rdb    redis.Scripter
	prefix string
}

// NewSlidingWindow returns a sliding window counter limiter. rdb can be a
// *redis.Client, *redis.ClusterClient or *redis.Ring.
func NewSlidingWindow(rdb redis.Scripter, opts ...Option) *SlidingWindowLimiter {
	o := buildOptions(opts)
	return &SlidingWindowLimiter{rdb: rdb, prefix: o.prefix}
}

// AllowN implements [Limiter].
func (l *SlidingWindowLimiter) AllowN(ctx context.Context, key string, rule Rule, n int64) (Result, error) {
	if err := rule.Validate(); err != nil {
		return Result{}, err
	}
	if n <= 0 || n > rule.Limit {
		return Result{}, fmt.Errorf("%w: n must be between 1 and %d, got %d", ErrInvalidCost, rule.Limit, n)
	}

	reply, err := slidingWindowScript.Run(ctx, l.rdb,
		[]string{l.redisKey(key)},
		rule.Limit, rule.Window.Milliseconds(), n,
	).Result()
	if err != nil {
		return Result{}, fmt.Errorf("ratelimit: sliding window: %w", err)
	}
	return parseReply(reply, rule.Limit)
}

func (l *SlidingWindowLimiter) redisKey(key string) string {
	return l.prefix + ":sw:{" + key + "}"
}
