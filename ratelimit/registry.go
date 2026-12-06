package ratelimit

import (
	"fmt"
	"sort"
	"sync"

	"github.com/redis/go-redis/v9"
)

// Factory builds a [Limiter] for an algorithm.
type Factory func(rdb redis.Scripter, opts ...Option) Limiter

var (
	registryMu sync.RWMutex
	registry   = map[Algorithm]Factory{
		TokenBucket:          func(rdb redis.Scripter, opts ...Option) Limiter { return NewTokenBucket(rdb, opts...) },
		SlidingWindowCounter: func(rdb redis.Scripter, opts ...Option) Limiter { return NewSlidingWindow(rdb, opts...) },
	}
)

// Register adds or replaces the factory for an algorithm. Engines created
// afterwards can use it.
func Register(alg Algorithm, f Factory) {
	registryMu.Lock()
	defer registryMu.Unlock()
	registry[alg] = f
}

// New builds the limiter registered for alg.
func New(alg Algorithm, rdb redis.Scripter, opts ...Option) (Limiter, error) {
	registryMu.RLock()
	f, ok := registry[alg]
	registryMu.RUnlock()
	if !ok {
		return nil, fmt.Errorf("%w: %q", ErrUnknownAlgorithm, alg)
	}
	return f(rdb, opts...), nil
}

// Algorithms lists the registered algorithms in sorted order.
func Algorithms() []Algorithm {
	registryMu.RLock()
	defer registryMu.RUnlock()
	algs := make([]Algorithm, 0, len(registry))
	for a := range registry {
		algs = append(algs, a)
	}
	sort.Slice(algs, func(i, j int) bool { return algs[i] < algs[j] })
	return algs
}
