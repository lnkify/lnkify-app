import { Redis } from "ioredis";
import { env } from "./env";
import { logger } from "./logger";

let redisPromise: Promise<Redis | null> | null = null;

const CONNECT_TIMEOUT_MS = 10000;
// After a failed connect, fast-fail to the in-memory/DB fallback for this long
// before attempting to reconnect. Without it, a configured-but-down Redis would
// make EVERY request pay a fresh CONNECT_TIMEOUT_MS connect attempt.
const FAILURE_COOLDOWN_MS = 30000;
let cooldownUntil = 0;

export function getRedis(): Promise<Redis | null> {
  if (redisPromise) return redisPromise;
  if (!env.REDIS_URL) {
    redisPromise = Promise.resolve(null);
    return redisPromise;
  }
  if (Date.now() < cooldownUntil) {
    // Recent connect failure — don't hammer a dead Redis with 10s connects.
    return Promise.resolve(null);
  }
  redisPromise = (async (): Promise<Redis | null> => {
    const r = new Redis(env.REDIS_URL!, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
      // Bound reconnection backoff; give up reconnecting after ~10 attempts so a
      // permanently-dead Redis surfaces as command errors rather than hanging.
      retryStrategy: (times) => (times > 10 ? null : Math.min(times * 200, 2000)),
    });
    r.on("error", (err) => {
      logger.error({ err: err.message }, "redis error");
    });
    try {
      // Explicit connect with a hard timeout so a misconfigured/unreachable
      // Redis rejects instead of leaving the cached promise pending forever
      // (which would deadlock startup and every Redis-fallback path).
      await Promise.race([
        r.connect(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("redis connect timeout")), CONNECT_TIMEOUT_MS),
        ),
      ]);
      return r;
    } catch (err: unknown) {
      logger.error({ err: err instanceof Error ? err.message : String(err) }, "redis connect failed; continuing without redis");
      r.disconnect();
      // Reset so a later call can retry connecting, but only after a cooldown so
      // an outage fast-fails to the fallback instead of paying a 10s connect on
      // every request.
      cooldownUntil = Date.now() + FAILURE_COOLDOWN_MS;
      redisPromise = null;
      return null;
    }
  })();
  return redisPromise;
}
