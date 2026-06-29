import { describe, it } from "node:test";
import assert from "node:assert";
import type { Redis } from "ioredis";
import {
  RedisSessionStore,
  RESERVE_OK,
  RESERVE_GLOBAL_FULL,
  RESERVE_IDENTITY_FULL,
} from "../redisSessionStore";

// In-memory sorted-set fake covering the ZSET ops the store uses (zadd, zrem,
// zcard, zremrangebyscore, multi) plus an `eval` that EMULATES RESERVE_LUA. The
// emulation mirrors the script's logic so the store's argument marshalling and
// the prune→cap→add ordering are exercised. NOTE: this verifies the algorithm as
// understood here, NOT the literal Lua string running on a real Redis — the
// atomic Lua path still needs an integration smoke test against live Redis.
function makeFakeRedis(): Redis {
  const sets = new Map<string, Map<string, number>>();
  const setOf = (k: string): Map<string, number> => {
    let s = sets.get(k);
    if (!s) { s = new Map(); sets.set(k, s); }
    return s;
  };
  const zadd = (k: string, score: number, member: string): void => { setOf(k).set(member, score); };
  const zrem = (k: string, member: string): void => {
    const s = sets.get(k);
    if (s) { s.delete(member); if (s.size === 0) sets.delete(k); }
  };
  const zcard = (k: string): number => sets.get(k)?.size ?? 0;
  const pruneTo = (k: string, max: number): void => {
    const s = sets.get(k);
    if (!s) return;
    for (const [m, score] of s) if (score <= max) s.delete(m);
    if (s.size === 0) sets.delete(k);
  };

  const fake = {
    zadd(k: string, score: number, member: string): Promise<number> {
      const existed = setOf(k).has(member);
      zadd(k, score, member);
      return Promise.resolve(existed ? 0 : 1);
    },
    zrem(k: string, member: string): Promise<number> {
      const had = sets.get(k)?.has(member) ?? false;
      zrem(k, member);
      return Promise.resolve(had ? 1 : 0);
    },
    zcard(k: string): Promise<number> {
      return Promise.resolve(zcard(k));
    },
    zremrangebyscore(k: string, _min: string, max: string): Promise<number> {
      const before = zcard(k);
      pruneTo(k, Number(max));
      return Promise.resolve(before - zcard(k));
    },
    multi() {
      const ops: Array<() => void> = [];
      const m = {
        zadd(k: string, score: number, member: string) { ops.push(() => zadd(k, score, member)); return m; },
        zrem(k: string, member: string) { ops.push(() => zrem(k, member)); return m; },
        exec(): Promise<unknown[]> { ops.forEach((o) => o()); return Promise.resolve([]); },
      };
      return m;
    },
    eval(_script: string, numkeys: number, ...rest: Array<string | number>): Promise<number> {
      const keys = rest.slice(0, numkeys).map(String);
      const argv = rest.slice(numkeys).map(String);
      const gKey = keys[0] ?? "";
      const idKey = keys[1] ?? "";
      const now = Number(argv[0] ?? "0");
      const expiry = Number(argv[1] ?? "0");
      const gCap = Number(argv[2] ?? "0");
      const pCap = Number(argv[3] ?? "0");
      const gMember = argv[4] ?? "";
      const sMember = argv[5] ?? "";
      pruneTo(gKey, now);
      pruneTo(idKey, now);
      if (zcard(gKey) >= gCap) return Promise.resolve(RESERVE_GLOBAL_FULL);
      if (zcard(idKey) >= pCap) return Promise.resolve(RESERVE_IDENTITY_FULL);
      zadd(gKey, expiry, gMember);
      zadd(idKey, expiry, sMember);
      return Promise.resolve(RESERVE_OK);
    },
  };
  return fake as unknown as Redis;
}

void describe("RedisSessionStore (atomic ZSET cap)", () => {
  void it("reserve adds a slot and reports counts globally and per identity", async () => {
    const s = new RedisSessionStore(makeFakeRedis());
    assert.strictEqual(await s.reserve("u1", "a", 60000, 100, 10), RESERVE_OK);
    assert.strictEqual(await s.reserve("u1", "b", 60000, 100, 10), RESERVE_OK);
    assert.strictEqual(await s.reserve("u2", "c", 60000, 100, 10), RESERVE_OK);

    assert.strictEqual(await s.count(), 3);       // global
    assert.strictEqual(await s.count("u1"), 2);   // per-identity
    assert.strictEqual(await s.count("u2"), 1);
  });

  void it("rejects with IDENTITY_FULL when the per-identity cap is reached", async () => {
    const s = new RedisSessionStore(makeFakeRedis());
    assert.strictEqual(await s.reserve("u1", "a", 60000, 100, 2), RESERVE_OK);
    assert.strictEqual(await s.reserve("u1", "b", 60000, 100, 2), RESERVE_OK);
    assert.strictEqual(await s.reserve("u1", "c", 60000, 100, 2), RESERVE_IDENTITY_FULL);
    // A different identity is unaffected by another's per-identity cap.
    assert.strictEqual(await s.reserve("u2", "d", 60000, 100, 2), RESERVE_OK);
  });

  void it("rejects with GLOBAL_FULL when the global cap is reached", async () => {
    const s = new RedisSessionStore(makeFakeRedis());
    assert.strictEqual(await s.reserve("u1", "a", 60000, 2, 10), RESERVE_OK);
    assert.strictEqual(await s.reserve("u2", "b", 60000, 2, 10), RESERVE_OK);
    assert.strictEqual(await s.reserve("u3", "c", 60000, 2, 10), RESERVE_GLOBAL_FULL);
  });

  void it("prunes expired slots so they don't inflate the count (no drift)", async () => {
    const s = new RedisSessionStore(makeFakeRedis());
    // ttl 0 ⇒ expiry == now, which the prune (score <= now) removes on next call.
    assert.strictEqual(await s.reserve("u1", "stale", 0, 1, 1), RESERVE_OK);
    // Despite a cap of 1, the stale slot is pruned and a fresh one fits.
    assert.strictEqual(await s.reserve("u1", "fresh", 60000, 1, 1), RESERVE_OK);
    assert.strictEqual(await s.count("u1"), 1);
  });

  void it("remove drops a slot from both the global and identity sets", async () => {
    const s = new RedisSessionStore(makeFakeRedis());
    await s.reserve("u1", "a", 60000, 100, 10);
    await s.reserve("u1", "b", 60000, 100, 10);
    await s.remove("u1", "a");
    assert.strictEqual(await s.count("u1"), 1);
    assert.strictEqual(await s.count(), 1);
  });

  void it("refresh keeps an active slot from being pruned", async () => {
    const s = new RedisSessionStore(makeFakeRedis());
    await s.reserve("u1", "a", 1, 100, 10); // about to expire (score == now)
    await s.refresh("u1", "a", 60000);      // extend well into the future
    assert.strictEqual(await s.count("u1"), 1); // survives the prune in count()
  });
});
