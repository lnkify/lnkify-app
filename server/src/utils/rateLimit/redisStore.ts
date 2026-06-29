import { Redis } from "ioredis";
import type { RateLimitStore, RateLimitResult } from "./store";

export class RedisRateLimitStore implements RateLimitStore {
  constructor(private redis: Redis) {}

  async hit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const windowStart = now - windowMs;

    const script = `
      local key = KEYS[1]
      local now = tonumber(ARGV[1])
      local windowStart = tonumber(ARGV[2])
      local windowMs = tonumber(ARGV[3])

      redis.call('ZREMRANGEBYSCORE', key, 0, windowStart)
      local count = redis.call('ZCARD', key)
      redis.call('ZADD', key, now, now .. '-' .. math.random())
      redis.call('EXPIRE', key, math.ceil(windowMs / 1000) + 1)
      count = count + 1

      return {count, math.ceil(windowMs / 1000)}
    `;

    const result = await this.redis.eval(
      script, 1, key, now.toString(), windowStart.toString(), windowMs.toString()
    ) as [number, number];

    const count = Number(result[0]);
    const ttlSeconds = Number(result[1]);
    const resetAt = now + ttlSeconds * 1000;
    const allowed = count <= limit;
    const remaining = Math.max(0, limit - count);

    return { allowed, remaining, resetAt };
  }

  async reset(key: string): Promise<void> {
    await this.redis.del(key);
  }
}
