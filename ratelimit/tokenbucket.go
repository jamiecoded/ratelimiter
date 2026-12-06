package ratelimit

import (
	"context"
	"fmt"
	"strconv"

	"github.com/redis/go-redis/v9"
)

// TokenBucketLimiter implements the token bucket algorithm in Redis.
type TokenBucketLimiter struct {
	rdb    redis.Scripter
	prefix string
}

// NewTokenBucket returns a token bucket limiter. rdb can be a *redis.Client,
// *redis.ClusterClient or *redis.Ring.
func NewTokenBucket(rdb redis.Scripter, opts ...Option) *TokenBucketLimiter {
	o := buildOptions(opts)
	return &TokenBucketLimiter{rdb: rdb, prefix: o.prefix}
}

// AllowN implements [Limiter].
func (l *TokenBucketLimiter) AllowN(ctx context.Context, key string, rule Rule, n int64) (Result, error) {
	if err := rule.Validate(); err != nil {
		return Result{}, err
	}
	capacity := rule.Limit
	if rule.Burst > 0 {
		capacity = rule.Burst
	}
	if n <= 0 || n > capacity {
		return Result{}, fmt.Errorf("%w: n must be between 1 and %d, got %d", ErrInvalidCost, capacity, n)
	}
	ratePerMs := float64(rule.Limit) / float64(rule.Window.Milliseconds())

	reply, err := tokenBucketScript.Run(ctx, l.rdb,
		[]string{l.redisKey(key)},
		capacity, strconv.FormatFloat(ratePerMs, 'f', -1, 64), n,
	).Result()
	if err != nil {
		return Result{}, fmt.Errorf("ratelimit: token bucket: %w", err)
	}
	return parseReply(reply, capacity)
}

// The hash tag keeps each key's state in one Redis Cluster slot.
func (l *TokenBucketLimiter) redisKey(key string) string {
	return l.prefix + ":tb:{" + key + "}"
}
