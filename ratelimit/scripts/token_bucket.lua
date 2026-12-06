-- Token bucket.
-- The bucket holds up to `capacity` tokens and refills continuously at `rate`
-- tokens per millisecond. A request costing `cost` tokens is allowed if enough
-- tokens are available. Read, refill and write happen atomically in Redis.
--
-- KEYS[1]  hash key holding {tokens, ts}
-- ARGV[1]  capacity (max tokens)
-- ARGV[2]  refill rate in tokens per millisecond
-- ARGV[3]  cost of this request
-- Returns  {allowed, remaining, retry_after_ms, reset_after_ms}

local capacity = tonumber(ARGV[1])
local rate     = tonumber(ARGV[2])
local cost     = tonumber(ARGV[3])

-- Use the Redis clock so clock drift between app servers cannot skew results.
local t   = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

local state  = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(state[1])
local ts     = tonumber(state[2])

if tokens == nil or ts == nil then
  tokens, ts = capacity, now
elseif now > ts then
  tokens = math.min(capacity, tokens + (now - ts) * rate)
  ts = now
end
-- if now < ts the clock moved backwards; keep the stored state

local allowed, retry = 0, 0
if tokens >= cost then
  allowed = 1
  tokens = tokens - cost
else
  retry = math.max(1, math.ceil((cost - tokens) / rate))
end

local reset = math.ceil((capacity - tokens) / rate)

redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', ts)
-- once the bucket would be full again, a missing key means the same thing
redis.call('PEXPIRE', KEYS[1], reset + 1000)

return { allowed, math.floor(tokens), retry, reset }
