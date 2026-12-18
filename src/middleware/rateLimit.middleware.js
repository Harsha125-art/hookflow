
import redis from "../config/redis.js";

const tokenBucketScript = `
  local key = KEYS[1]

  local capacity = tonumber(ARGV[1])
  local refillRate = tonumber(ARGV[2])

  -- Use Redis server time to avoid API instance clock differences
  local time = redis.call("TIME")
  local now = tonumber(time[1]) * 1000
      + math.floor(tonumber(time[2]) / 1000)

  local values = redis.call(
    "HMGET", key, "tokens", "lastRefill"
  )

  local tokens = tonumber(values[1])
  local lastRefill = tonumber(values[2])

  if tokens == nil then
    tokens = capacity
    lastRefill = now
  end

  -- Refill tokens according to elapsed time
  local elapsed = math.max(0, now - lastRefill)

  tokens = math.min(
    capacity,
    tokens + (elapsed / 1000) * refillRate
  )

  local allowed = 0
  local retryAfter = 0

  if tokens >= 1 then
    tokens = tokens - 1
    allowed = 1
  else
    retryAfter = math.ceil((1 - tokens) / refillRate * 1000)
  end

  redis.call(
    "HSET", key,
    "tokens", tokens,
    "lastRefill", now
  )

  redis.call(
    "PEXPIRE", key,
    math.ceil(capacity / refillRate * 2000)
  )

  return {
    allowed,
    math.floor(tokens),
    retryAfter
  }
`;

export const rateLimitTenant = async (req, res, next) => {
  try {
    const tenantId = req.tenant.id;

    const capacity = 5;
    const refillRate = 1;

    console.log("Rate limiter called for tenant:", tenantId);

    const result = await redis.eval(
      tokenBucketScript,
      1,
      `rate-limit:tenant:${tenantId}`,
      capacity,
      refillRate
    );

   

    const [allowed, remaining, retryAfter] = result;

    res.setHeader("X-RateLimit-Limit", capacity);
    res.setHeader("X-RateLimit-Remaining", remaining);

    if (Number(allowed) === 0) {
      res.setHeader(
        "Retry-After",
        Math.ceil(retryAfter / 1000)
      );

      return res.status(429).json({
        error: "Too many requests",
        message: "Tenant rate limit exceeded",
        retryAfterMs: retryAfter,
      });
    }

    next();
  } catch (error) {
    console.error("Rate limiter error:", error);

    return res.status(503).json({
      error: "Rate limiting service unavailable",
    });
  }
};
