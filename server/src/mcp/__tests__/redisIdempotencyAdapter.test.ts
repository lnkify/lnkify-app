import { describe, it } from "node:test";
import assert from "node:assert";
import type { Redis } from "ioredis";
import type { IdempotencyRecord } from "@reaatech/idempotency-middleware";
import { RedisIdempotencyAdapter } from "../redisIdempotencyAdapter";

// Minimal in-memory fake covering only the ioredis methods the adapter uses.
// TTL is not time-enforced — the contract tests don't depend on expiry timing.
function makeFakeRedis(): Redis {
  const store = new Map<string, string>();
  const fake = {
    set(key: string, value: string, ...args: unknown[]): Promise<"OK" | null> {
      const nx = args.includes("NX");
      if (nx && store.has(key)) return Promise.resolve(null);
      store.set(key, value);
      return Promise.resolve("OK");
    },
    get(key: string): Promise<string | null> {
      return Promise.resolve(store.has(key) ? store.get(key)! : null);
    },
    del(key: string): Promise<number> {
      return Promise.resolve(store.delete(key) ? 1 : 0);
    },
    exists(key: string): Promise<number> {
      return Promise.resolve(store.has(key) ? 1 : 0);
    },
  };
  return fake as unknown as Redis;
}

function makeRecord(response: unknown): IdempotencyRecord {
  return { response, statusCode: 200, createdAt: Date.now(), ttl: 60000 };
}

void describe("RedisIdempotencyAdapter", () => {
  void it("round-trips a plain-object response through set/get", async () => {
    const adapter = new RedisIdempotencyAdapter(makeFakeRedis());
    await adapter.set("k1", makeRecord({ id: "lnk_1", ok: true }));
    const got = await adapter.get("k1");
    assert.ok(got);
    assert.deepStrictEqual(got.response, { id: "lnk_1", ok: true });
    assert.strictEqual(got.statusCode, 200);
  });

  void it("reconstructs an Error response via serialize/deserialize", async () => {
    const adapter = new RedisIdempotencyAdapter(makeFakeRedis());
    await adapter.set("k2", makeRecord(new Error("boom")));
    const got = await adapter.get("k2");
    assert.ok(got);
    assert.ok(got.response instanceof Error);
    assert.strictEqual(got.response.message, "boom");
  });

  void it("returns null for a missing key, and after delete", async () => {
    const adapter = new RedisIdempotencyAdapter(makeFakeRedis());
    assert.strictEqual(await adapter.get("missing"), null);
    await adapter.set("k3", makeRecord({ ok: true }));
    await adapter.delete("k3");
    assert.strictEqual(await adapter.get("k3"), null);
  });

  void it("enforces single-holder locks (NX) and releases", async () => {
    const adapter = new RedisIdempotencyAdapter(makeFakeRedis());
    assert.strictEqual(await adapter.acquireLock("lock1", 1000), true);
    assert.strictEqual(await adapter.acquireLock("lock1", 1000), false);
    await adapter.releaseLock("lock1");
    assert.strictEqual(await adapter.acquireLock("lock1", 1000), true);
  });

  void it("waitForLock resolves when free and throws on timeout when held", async () => {
    const adapter = new RedisIdempotencyAdapter(makeFakeRedis());
    // No lock held → resolves immediately.
    await adapter.waitForLock("free", 100, 10);

    await adapter.acquireLock("busy", 5000);
    await assert.rejects(
      () => adapter.waitForLock("busy", 50, 10),
      /Timed out waiting for idempotency lock/,
    );
  });
});
