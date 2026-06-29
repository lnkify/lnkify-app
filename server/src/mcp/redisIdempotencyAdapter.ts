import type { Redis } from "ioredis";
import {
  type StorageAdapter,
  type IdempotencyRecord,
  serializeResponse,
  deserializeResponse,
} from "@reaatech/idempotency-middleware";

/**
 * Redis-backed idempotency StorageAdapter. Shares a single ioredis connection
 * (owned by utils/redis.ts) across every MCP session, so idempotency keys
 * dedupe consistently across replicas — unlike the in-memory MemoryAdapter,
 * which is per-process.
 *
 * Records and locks live under distinct key namespaces. Responses are
 * round-tripped through the library's serialize/deserialize helpers so values
 * that don't survive JSON.stringify (e.g. Error instances) are reconstructed
 * faithfully on read.
 */
export class RedisIdempotencyAdapter implements StorageAdapter {
  private readonly recPrefix: string;
  private readonly lockPrefix: string;

  constructor(private redis: Redis, prefix = "mcp:idem:") {
    this.recPrefix = `${prefix}rec:`;
    this.lockPrefix = `${prefix}lock:`;
  }

  // The shared connection is established and torn down by utils/redis.ts and
  // the index.ts shutdown handler, so these are intentional no-ops.
  connect(): Promise<void> {
    return Promise.resolve();
  }

  disconnect(): Promise<void> {
    return Promise.resolve();
  }

  async get(key: string): Promise<IdempotencyRecord | null> {
    const raw = await this.redis.get(this.recPrefix + key);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as IdempotencyRecord;
    return { ...parsed, response: deserializeResponse(parsed.response) };
  }

  async set(key: string, record: IdempotencyRecord): Promise<void> {
    const payload: IdempotencyRecord = {
      ...record,
      response: serializeResponse(record.response),
    };
    const ttlMs = Math.max(1, Math.floor(record.ttl));
    await this.redis.set(this.recPrefix + key, JSON.stringify(payload), "PX", ttlMs);
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(this.recPrefix + key);
  }

  async acquireLock(key: string, ttl: number): Promise<boolean> {
    const ttlMs = Math.max(1, Math.floor(ttl));
    const result = await this.redis.set(this.lockPrefix + key, "1", "PX", ttlMs, "NX");
    return result === "OK";
  }

  async releaseLock(key: string): Promise<void> {
    await this.redis.del(this.lockPrefix + key);
  }

  async waitForLock(key: string, timeout: number, pollInterval: number): Promise<void> {
    const deadline = Date.now() + timeout;
    const lockKey = this.lockPrefix + key;
    const interval = Math.max(1, Math.floor(pollInterval));
    for (;;) {
      const exists = await this.redis.exists(lockKey);
      if (exists === 0) return;
      if (Date.now() >= deadline) {
        throw new Error(`Timed out waiting for idempotency lock: ${key}`);
      }
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
  }
}
