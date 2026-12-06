-- Sliding window counter.
-- Approximates a true sliding window with two fixed-window counters: the
-- previous window's count is weighted by how much of it still overlaps the
-- sliding window. Both counters live in one hash, so the script touches a
-- single key and is safe on Redis Cluster.
--
-- KEYS[1]  hash key holding {start, cur, prev, win}
-- ARGV[1]  limit (requests per window)
-- ARGV[2]  window length in milliseconds
-- ARGV[3]  cost of this request
-- Returns  {allowed, remaining, retry_after_ms, reset_after_ms}

local limit  = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local cost   = tonumber(ARGV[3])

local t   = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local window_start = now - (now % window)

-- Advances {start, cur, prev} to the fixed window of length w that contains now.
local function roll(start, cur, prev, w)
  local ws = now - (now % w)
  if ws > start then
    if ws - start == w then prev = cur else prev = 0 end
    start, cur = ws, 0
  end
  -- if ws < start the clock moved backwards; keep the stored window
  return start, cur, prev
end

local s     = redis.call('HMGET', KEYS[1], 'start', 'cur', 'prev', 'win')
local start = tonumber(s[1])
local cur   = tonumber(s[2]) or 0
local prev  = tonumber(s[3]) or 0
local old_w = tonumber(s[4]) or window

if start == nil then
  start, cur, prev = window_start, 0, 0
else
  start, cur, prev = roll(start, cur, prev, old_w)
  if old_w ~= window then
    -- the rule's window changed: carry the current estimate into the new window
    local e = math.min(math.max(now - start, 0), old_w)
    start, cur, prev = window_start, math.ceil(prev * (old_w - e) / old_w + cur), 0
  end
end

local elapsed = math.min(math.max(now - start, 0), window)
local count   = prev * (window - elapsed) / window + cur

local allowed, retry = 0, 0
if count + cost <= limit then
  allowed = 1
  cur = cur + cost
  count = count + cost
elseif cur + cost <= limit then
  -- prev > 0 here: wait until enough of the previous window has slid out
  retry = math.ceil(window * (1 - (limit - cur - cost) / prev)) - elapsed
else
  -- cur > 0 here: wait for the next window, where cur becomes the weighted prev
  retry = (window - elapsed) + math.max(0, math.ceil(window * (1 - (limit - cost) / cur)))
end
if allowed == 0 and retry < 1 then retry = 1 end

redis.call('HSET', KEYS[1], 'start', start, 'cur', cur, 'prev', prev, 'win', window)
-- after two full windows neither counter matters any more
redis.call('PEXPIRE', KEYS[1], start + 2 * window - now)

return { allowed, math.max(0, math.floor(limit - count)), retry, window - elapsed }
