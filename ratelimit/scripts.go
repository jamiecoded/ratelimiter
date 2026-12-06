package ratelimit

import (
	_ "embed"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

var (
	//go:embed scripts/token_bucket.lua
	tokenBucketSrc string
	//go:embed scripts/sliding_window.lua
	slidingWindowSrc string

	// Script.Run uses EVALSHA and falls back to EVAL when Redis returns NOSCRIPT.
	tokenBucketScript   = redis.NewScript(tokenBucketSrc)
	slidingWindowScript = redis.NewScript(slidingWindowSrc)
)

// parseReply decodes {allowed, remaining, retry_after_ms, reset_after_ms}.
func parseReply(reply any, limit int64) (Result, error) {
	arr, ok := reply.([]any)
	if !ok || len(arr) != 4 {
		return Result{}, fmt.Errorf("%w: %v", ErrUnexpectedReply, reply)
	}
	var v [4]int64
	for i, x := range arr {
		n, ok := x.(int64)
		if !ok {
			return Result{}, fmt.Errorf("%w: element %d is %T", ErrUnexpectedReply, i, x)
		}
		v[i] = n
	}
	return Result{
		Allowed:    v[0] == 1,
		Limit:      limit,
		Remaining:  v[1],
		RetryAfter: time.Duration(v[2]) * time.Millisecond,
		ResetAfter: time.Duration(v[3]) * time.Millisecond,
	}, nil
}
