import { Redis } from "ioredis";

// Cross-replica MCP session presence + caps, backed by two Redis sorted sets:
//
//   <prefix>z:global         members: `${userId}:${sessionId}`, score = expiry ms
//   <prefix>z:id:<userId>    members: `${sessionId}`,            score = expiry ms
//
// The cap decision is a single atomic Lua script (RESERVE_LUA): it first prunes
// members whose score (expiry) is in the past, then compares ZCARD against the
// caps, then ZADDs the new member — all in one round trip. This removes BOTH
// failure modes of the previous SCAN-count-then-create design:
//   - TOCTOU: count and insert are no longer two separate steps, so two replicas
//     can't both observe capacity and both insert.
//   - Counter drift: pruning is by score inside the same script, so expired
//     sessions never inflate the count (the reason plain INCR/DECR was avoided).
// Redis auto-deletes a sorted set once its last member is removed, so empty
// global/identity keys clean themselves up with no PEXPIRE bookkeeping.
const RESERVE_LUA = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', ARGV[1])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 1 end
if redis.call('ZCARD', KEYS[2]) >= tonumber(ARGV[4]) then return 2 end
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[5])
redis.call('ZADD', KEYS[2], ARGV[2], ARGV[6])
return 0
`;

/** Outcome of an atomic reservation attempt. */
export const RESERVE_OK = 0;
export const RESERVE_GLOBAL_FULL = 1;
export const RESERVE_IDENTITY_FULL = 2;

export class RedisSessionStore {
  constructor(private redis: Redis, private prefix = "mcp:session:") {}

  private get globalKey(): string {
    return `${this.prefix}z:global`;
  }

  private idKey(userId: string): string {
    return `${this.prefix}z:id:${userId}`;
  }

  private globalMember(userId: string, sessionId: string): string {
    return `${userId}:${sessionId}`;
  }

  // Atomically prune expired sessions, enforce the global and per-identity caps,
  // and (only if both have headroom) register the new session. Returns
  // RESERVE_OK / RESERVE_GLOBAL_FULL / RESERVE_IDENTITY_FULL.
  async reserve(
    userId: string,
    sessionId: string,
    ttlMs: number,
    globalCap: number,
    perIdentityCap: number,
  ): Promise<number> {
    const now = Date.now();
    const expiry = now + ttlMs;
    const res = await this.redis.eval(
      RESERVE_LUA,
      2,
      this.globalKey,
      this.idKey(userId),
      String(now),
      String(expiry),
      String(globalCap),
      String(perIdentityCap),
      this.globalMember(userId, sessionId),
      sessionId,
    );
    return Number(res);
  }

  // Extend a live session's expiry score in both sets so an active session isn't
  // pruned out of the cross-replica count while it's still in use.
  async refresh(userId: string, sessionId: string, ttlMs: number): Promise<void> {
    const expiry = Date.now() + ttlMs;
    const pipe = this.redis.multi();
    pipe.zadd(this.globalKey, expiry, this.globalMember(userId, sessionId));
    pipe.zadd(this.idKey(userId), expiry, sessionId);
    await pipe.exec();
  }

  // Drop a session from both sets (on close/expiry). Redis removes a now-empty
  // sorted set automatically.
  async remove(userId: string, sessionId: string): Promise<void> {
    const pipe = this.redis.multi();
    pipe.zrem(this.globalKey, this.globalMember(userId, sessionId));
    pipe.zrem(this.idKey(userId), sessionId);
    await pipe.exec();
  }

  // Live count after pruning expired members. Global when userId is omitted,
  // otherwise per-identity. Used by tests/inspection; the cap decision itself
  // happens inside reserve().
  async count(userId?: string): Promise<number> {
    const key = userId ? this.idKey(userId) : this.globalKey;
    await this.redis.zremrangebyscore(key, "-inf", Date.now());
    return this.redis.zcard(key);
  }
}
