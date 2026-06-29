import { describe, it } from "node:test";
import assert from "node:assert";
import type { GraphQLResolveInfo } from "graphql";

import type { PrismaClient } from "@prisma/client";
import type { Context } from "../../../context";
import type { RateLimitResult, RateLimitStore } from "../../../utils/rateLimit/store";

import createApiKeyResolvers from "../createApiKey";
import getApiKeysResolvers from "../getApiKeys";
import revokeApiKeyResolvers from "../revokeApiKey";

process.env.APIKEY_PEPPER = "test-pepper-do-not-use-in-prod00";

async function resolve<T>(fn: T, parent: unknown, args: unknown, ctx: Context, info: GraphQLResolveInfo): Promise<unknown> {
  const untyped = fn as (p: unknown, a: unknown, c: Context, i: GraphQLResolveInfo) => unknown;
  const result = untyped(parent, args, ctx, info);
  return result instanceof Promise ? result : Promise.resolve(result);
}

interface ApiKeyRow {
  id: string;
  userId: string;
  label: string;
  hashedKey: string;
  prefix: string;
  last4: string;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StubApiKeyStore {
  keys: ApiKeyRow[];
}

function makeApiKeyRow(overrides: Partial<ApiKeyRow> & { id: string; userId: string }): ApiKeyRow {
  const now = new Date();
  return {
    label: "default",
    hashedKey: "hash-default",
    prefix: "lf_live_",
    last4: "xxxx",
    lastUsedAt: null,
    expiresAt: null,
    revokedAt: null,
    updatedAt: now,
    createdAt: now,
    ...overrides,
  };
}

function buildFakePrisma(store: StubApiKeyStore) {
  return {
    apiKey: {
      count: ({ where }: { where: { userId: string; revokedAt: null } }): number => {
        return store.keys.filter(
          (k) => k.userId === where.userId && k.revokedAt === null
        ).length;
      },

      create: ({ data }: { data: Record<string, unknown> }): unknown => {
        const id = `key_${store.keys.length}_${Date.now()}`;
        const now = new Date();
        const record: ApiKeyRow = {
          id,
          userId: data.userId as string,
          label: data.label as string,
          hashedKey: data.hashedKey as string,
          prefix: data.prefix as string,
          last4: data.last4 as string,
          lastUsedAt: null,
          expiresAt: (data.expiresAt as Date | null) ?? null,
          revokedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        store.keys.push(record);
        return record;
      },

      findMany: ({
        where,
        orderBy,
      }: {
        where: { userId: string; revokedAt: null };
        orderBy: { createdAt: "desc" };
      }): ApiKeyRow[] => {
        const results = store.keys.filter(
          (k) => k.userId === where.userId && k.revokedAt === null
        );
        if (orderBy?.createdAt === "desc") {
          results.reverse();
        }
        return results;
      },

      updateMany: ({
        where,
        data,
      }: {
        where: { id: string; userId: string };
        data: { revokedAt: Date };
      }): { count: number } => {
        const matched = store.keys.filter(
          (k) => k.id === where.id && k.userId === where.userId
        );
        for (const k of matched) {
          k.revokedAt = data.revokedAt;
        }
        return { count: matched.length };
      },
    },
  };
}

function buildFakeRateLimitStore(): RateLimitStore {
  return {
    hit: (_key: string, _limit: number, _windowMs: number): Promise<RateLimitResult> =>
      Promise.resolve({ allowed: true, remaining: 100, resetAt: Date.now() + 60000 }),
  };
}

const emptyInfo = {} as GraphQLResolveInfo;
const emptyParent = {} as Record<string, never>;

function buildCtx(userId: string, store: StubApiKeyStore): Context {
  const ctx = {
    request: {} as Context["request"],
    prisma: buildFakePrisma(store) as unknown as PrismaClient,
    userId,
    apiKeyId: null,
    jti: null,
    getUserId: (ctx: Context, _throwErrors?: boolean): string | null => ctx.userId,
    rateLimitStore: buildFakeRateLimitStore(),
    redis: null,
    entitlements: null,
  } satisfies Context;
  return ctx;
}

void describe("createApiKey", () => {
  void it("returns a plaintext secret while the stored row has only a hash", async () => {
    const store: StubApiKeyStore = { keys: [] };
    const ctx = buildCtx("user-1", store);

    const result = await resolve(createApiKeyResolvers.Mutation!.createApiKey!, emptyParent, { label: "My Key" }, ctx, emptyInfo) as { secret: string };

    assert.ok(typeof result.secret === "string");
    assert.ok(result.secret.length > 0);

    const stored = store.keys[0];
    assert.ok(stored, "key should be stored");
    assert.notEqual(stored.hashedKey, result.secret);
  });

  void it("rejects creation when 12 active keys exist", async () => {
    const store: StubApiKeyStore = { keys: [] };
    for (let i = 0; i < 12; i++) {
      store.keys.push(
        makeApiKeyRow({
          id: `k-${i}`,
          userId: "user-1",
          label: `Key ${i}`,
          hashedKey: `hash-${i}`,
        })
      );
    }

    const ctx = buildCtx("user-1", store);

    await assert.rejects(
      () => resolve(createApiKeyResolvers.Mutation!.createApiKey!, emptyParent, { label: "Key 13" }, ctx, emptyInfo),
      /Maximum of 12 active API keys reached/,
    );
  });

  void it("defaults expiresAt to now + APIKEY_MAX_TTL_DAYS when not provided", async () => {
    const store: StubApiKeyStore = { keys: [] };
    const ctx = buildCtx("user-1", store);

    const before = Date.now();
    await resolve(createApiKeyResolvers.Mutation!.createApiKey!, emptyParent, { label: "My Key" }, ctx, emptyInfo);
    const after = Date.now();

    const storedExpiresAt = store.keys[0]?.expiresAt;
    assert.ok(storedExpiresAt instanceof Date);

    const maxDays = parseInt(process.env.APIKEY_MAX_TTL_DAYS ?? "365", 10);
    const maxTtlMs = maxDays * 24 * 60 * 60 * 1000;
    const expiresTime = storedExpiresAt.getTime();

    assert.ok(expiresTime >= before + maxTtlMs - 1000);
    assert.ok(expiresTime <= after + maxTtlMs + 1000);
  });

  void it("throws when label is empty or whitespace-only", async () => {
    const store: StubApiKeyStore = { keys: [] };
    const ctx = buildCtx("user-1", store);

    await assert.rejects(
      () => resolve(createApiKeyResolvers.Mutation!.createApiKey!, emptyParent, { label: "" }, ctx, emptyInfo),
      /Label is required/,
    );

    await assert.rejects(
      () => resolve(createApiKeyResolvers.Mutation!.createApiKey!, emptyParent, { label: "   " }, ctx, emptyInfo),
      /Label is required/,
    );
  });
});

void describe("getApiKeys", () => {
  void it("lists only active (non-revoked) keys for the user", async () => {
    const store: StubApiKeyStore = {
      keys: [
        makeApiKeyRow({
          id: "k1",
          userId: "user-1",
          label: "active-1",
          hashedKey: "h1",
          createdAt: new Date(2025, 0, 2),
        }),
        makeApiKeyRow({
          id: "k2",
          userId: "user-1",
          label: "revoked",
          hashedKey: "h2",
          revokedAt: new Date(),
          createdAt: new Date(2025, 0, 1),
        }),
        makeApiKeyRow({
          id: "k3",
          userId: "user-2",
          label: "other-user",
          hashedKey: "h3",
        }),
      ],
    };

    const ctx = buildCtx("user-1", store);
    const result = await resolve(getApiKeysResolvers.Query!.getApiKeys!, emptyParent, {}, ctx, emptyInfo) as ApiKeyRow[];

    assert.equal(result.length, 1);
    assert.equal(result[0]?.id, "k1");
  });

  void it("never carries a secret field on returned rows", async () => {
    const store: StubApiKeyStore = {
      keys: [
        makeApiKeyRow({
          id: "k1",
          userId: "user-1",
          label: "test",
          hashedKey: "abc123",
        }),
      ],
    };

    const ctx = buildCtx("user-1", store);
    const result = await resolve(getApiKeysResolvers.Query!.getApiKeys!, emptyParent, {}, ctx, emptyInfo) as ApiKeyRow[];

    assert.equal(result.length, 1);
    assert.ok(!("secret" in result[0]!));
  });
});

void describe("revokeApiKey", () => {
  void it("sets revokedAt on the owned key", async () => {
    const store: StubApiKeyStore = {
      keys: [
        makeApiKeyRow({
          id: "k1",
          userId: "user-1",
          label: "to-revoke",
          hashedKey: "h1",
        }),
      ],
    };

    const ctx = buildCtx("user-1", store);
    const result = await resolve(revokeApiKeyResolvers.Mutation!.revokeApiKey!, emptyParent, { id: "k1" }, ctx, emptyInfo) as boolean;

    assert.equal(result, true);
    assert.ok(store.keys[0]!.revokedAt instanceof Date);
  });

  void it("is ownership-scoped — another user's key is not affected", async () => {
    const store: StubApiKeyStore = {
      keys: [
        makeApiKeyRow({ id: "shared-id", userId: "user-1", label: "u1", hashedKey: "h1" }),
        makeApiKeyRow({ id: "shared-id", userId: "user-2", label: "u2", hashedKey: "h2" }),
      ],
    };

    const ctx = buildCtx("user-1", store);
    await resolve(revokeApiKeyResolvers.Mutation!.revokeApiKey!, emptyParent, { id: "shared-id" }, ctx, emptyInfo);

    assert.ok(store.keys[0]!.revokedAt instanceof Date);
    assert.equal(store.keys[1]!.revokedAt, null);
  });

  void it("returns true even when key is already revoked (idempotent)", async () => {
    const store: StubApiKeyStore = {
      keys: [
        makeApiKeyRow({
          id: "k1",
          userId: "user-1",
          label: "already-revoked",
          hashedKey: "h1",
          revokedAt: new Date(),
        }),
      ],
    };

    const ctx = buildCtx("user-1", store);
    const result1 = await resolve(revokeApiKeyResolvers.Mutation!.revokeApiKey!, emptyParent, { id: "k1" }, ctx, emptyInfo) as boolean;
    assert.equal(result1, true);

    const result2 = await resolve(revokeApiKeyResolvers.Mutation!.revokeApiKey!, emptyParent, { id: "k1" }, ctx, emptyInfo) as boolean;
    assert.equal(result2, true);
  });
});
