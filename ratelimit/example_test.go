package ratelimit_test

import (
	"context"
	"fmt"
	"time"

	"github.com/jamiecoded/ratelimiter/ratelimit"
	"github.com/redis/go-redis/v9"
)

func ExampleEngine() {
	rdb := redis.NewClient(&redis.Options{Addr: "localhost:6379"})
	engine := ratelimit.NewEngine(rdb)

	// Switch algorithms by changing this field, e.g. from config.
	rule := ratelimit.Rule{Algorithm: ratelimit.SlidingWindowCounter, Limit: 100, Window: time.Minute}

	res, err := engine.Allow(context.Background(), "user:42", rule)
	if err != nil {
		return // Redis unavailable; fail-open handling arrives in step 2
	}
	if !res.Allowed {
		fmt.Printf("429, retry in %s\n", res.RetryAfter)
	}
}
