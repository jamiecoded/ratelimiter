REDIS_ADDR ?= localhost:6379

.PHONY: test test-all bench vet redis-up redis-down

test:            ## unit tests (in-process Redis with a controllable clock)
	go test -race ./...

test-all:        ## unit + concurrency tests against a real Redis
	REDIS_ADDR=$(REDIS_ADDR) go test -race -count=1 ./...

bench:           ## per-call latency of each algorithm against a real Redis
	REDIS_ADDR=$(REDIS_ADDR) go test -run '^$$' -bench . -benchtime 3s ./ratelimit

vet:
	go vet ./...

redis-up:
	docker run -d --rm --name rl-redis -p 6379:6379 redis:7-alpine

redis-down:
	docker stop rl-redis
