import { getRedis } from "./redis";

// Revoked JWTs (by jti). Backed by Redis when REDIS_URL is set so a logout is
// honored across every replica; falls back to an in-process Map for
// single-instance / no-Redis deployments (where it is still correct).
const TTL_SECONDS = 86400 * 7; // matches the 7-day JWT expiry
const REDIS_PREFIX = "jwt:revoked:";

const memory = new Map<string, number>();

export async function revokeToken(jti: string): Promise<void> {
  const redis = await getRedis();
  if (redis) {
    await redis.set(`${REDIS_PREFIX}${jti}`, "1", "EX", TTL_SECONDS);
    return;
  }
  memory.set(jti, Date.now() + TTL_SECONDS * 1000);
}

export async function isTokenRevoked(jti: string): Promise<boolean> {
  const redis = await getRedis();
  if (redis) {
    return (await redis.exists(`${REDIS_PREFIX}${jti}`)) === 1;
  }
  const expiresAt = memory.get(jti);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    memory.delete(jti);
    return false;
  }
  return true;
}

// Sweep expired entries from the in-memory fallback. Redis expires its own keys.
const blocklistCleanup = setInterval(() => {
  const now = Date.now();
  for (const [jti, expiresAt] of memory.entries()) {
    if (now > expiresAt) memory.delete(jti);
  }
}, 3600000);
blocklistCleanup.unref();
