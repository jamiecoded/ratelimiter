package ratelimit

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// Fires 2,000 requests from 200 goroutines at once against a real Redis. If
// the read-check-write were not atomic, more than `limit` would get through.
func TestConcurrentRequestsNeverExceedLimit(t *testing.T) {
	rdb := realRedis(t)
	e := NewEngine(rdb)

	for _, alg := range []Algorithm{TokenBucket, SlidingWindowCounter} {
		t.Run(string(alg), func(t *testing.T) {
			const limit, workers, perWorker = 100, 200, 10
			rule := Rule{Algorithm: alg, Limit: limit, Window: time.Hour}
			key := fmt.Sprintf("test:%s:%d", alg, time.Now().UnixNano())

			var allowed, denied atomic.Int64
			var wg sync.WaitGroup
			errs := make(chan error, workers)
			start := make(chan struct{})
			for w := 0; w < workers; w++ {
				wg.Add(1)
				go func() {
					defer wg.Done()
					<-start
					for i := 0; i < perWorker; i++ {
						res, err := e.Allow(context.Background(), key, rule)
						if err != nil {
							errs <- err
							return
						}
						if res.Allowed {
							allowed.Add(1)
						} else {
							denied.Add(1)
						}
					}
				}()
			}
			close(start)
			wg.Wait()
			close(errs)
			for err := range errs {
				t.Fatal(err)
			}
			if allowed.Load() != limit || denied.Load() != workers*perWorker-limit {
				t.Fatalf("allowed %d denied %d, want %d allowed", allowed.Load(), denied.Load(), limit)
			}
		})
	}
}

func BenchmarkEngine(b *testing.B) {
	rdb := realRedis(b)
	e := NewEngine(rdb)
	for _, alg := range []Algorithm{TokenBucket, SlidingWindowCounter} {
		b.Run(string(alg), func(b *testing.B) {
			rule := Rule{Algorithm: alg, Limit: 1 << 40, Window: time.Second}
			key := fmt.Sprintf("bench:%s:%d", alg, time.Now().UnixNano())
			b.RunParallel(func(pb *testing.PB) {
				for pb.Next() {
					if _, err := e.Allow(context.Background(), key, rule); err != nil {
						b.Error(err)
						return
					}
				}
			})
		})
	}
}
