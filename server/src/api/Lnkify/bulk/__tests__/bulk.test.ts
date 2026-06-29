import { describe, it } from "node:test";
import assert from "node:assert";
import type { GraphQLResolveInfo } from "graphql";

process.env.JWT_SECRET = "test-jwt-secret00000000000000000";
process.env.APIKEY_PEPPER = "test-pepper000000000000000000000";
process.env.DATABASE_URL = "postgresql://test";
process.env.BILLING_ENFORCE = "false";
process.env.REQUIRE_AUTH_FOR_CREATE = "false";

import { Prisma } from "@prisma/client";
import type { Context } from "../../../../context";
import createLnkifiesResolvers from "../createLnkifies";
import updateLnkifiesResolvers from "../updateLnkifies";
import deleteLnkifiesResolvers from "../deleteLnkifies";

// ── In-memory prisma double covering only the ops the bulk resolvers use. ──
interface LnkifyRow {
  id: string;
  lnkify: string;
  target: string;
  userId: string | null;
  title: string | null;
  enableTracking: boolean;
  domainId: string | null;
  hitCount: number;
  rules: unknown;
}

function makePrisma(seed: LnkifyRow[] = []) {
  const rows = [...seed];
  let seq = seed.length;
  const lnkify = {
    count: ({ where }: { where: { lnkify: string; domainId?: string | null } }) =>
      Promise.resolve(rows.filter((r) => r.lnkify === where.lnkify && (r.domainId ?? null) === (where.domainId ?? null)).length),
    create: ({ data }: { data: Partial<LnkifyRow> & { lnkify: string; target: string } }) => {
      // Emulate the (lnkify, domainId) unique constraint with a real Prisma
      // error so the resolver's instanceof + P2002 branch is exercised.
      if (rows.some((r) => r.lnkify === data.lnkify && (r.domainId ?? null) === (data.domainId ?? null))) {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
      }
      const row: LnkifyRow = {
        id: `lnk_${seq++}`,
        lnkify: data.lnkify,
        target: data.target,
        userId: data.userId ?? null,
        title: data.title ?? null,
        enableTracking: data.enableTracking ?? false,
        domainId: data.domainId ?? null,
        hitCount: 0,
        rules: data.rules ?? null,
      };
      rows.push(row);
      return Promise.resolve(row);
    },
    updateMany: ({ where, data }: { where: { id: string; userId: string }; data: Record<string, unknown> }) => {
      const row = rows.find((r) => r.id === where.id && r.userId === where.userId);
      if (!row) return Promise.resolve({ count: 0 });
      Object.assign(row, data);
      return Promise.resolve({ count: 1 });
    },
    deleteMany: ({ where }: { where: { id: string; userId: string } }) => {
      const i = rows.findIndex((r) => r.id === where.id && r.userId === where.userId);
      if (i === -1) return Promise.resolve({ count: 0 });
      rows.splice(i, 1);
      return Promise.resolve({ count: 1 });
    },
    findUnique: ({ where }: { where: { id?: string; lnkify?: string }; select?: unknown }) => {
      const row = rows.find((r) => (where.id ? r.id === where.id : r.lnkify === where.lnkify));
      return Promise.resolve(row ?? null);
    },
    findMany: ({ where }: { where: { id?: { in: string[] }; userId?: string } }) => {
      const ids = where.id?.in ?? null;
      return Promise.resolve(
        rows.filter((r) => (ids ? ids.includes(r.id) : true) && (where.userId ? r.userId === where.userId : true)),
      );
    },
  };
  return { store: rows, prisma: { lnkify } as unknown as Context["prisma"] };
}

function makeCtx(prisma: Context["prisma"], userId: string | null): Context {
  return {
    request: {} as Context["request"],
    prisma,
    userId,
    apiKeyId: null,
    jti: null,
    getUserId: (ctx: Context, throwErrors = true): string | null => {
      if (ctx.userId) return ctx.userId;
      if (throwErrors) throw new Error("You need to be authenticated.");
      return null;
    },
    rateLimitStore: {
      hit: () => Promise.resolve({ allowed: true, remaining: 100, resetAt: Date.now() + 60000 }),
    },
    redis: null,
    entitlements: null,
  };
}

const info = {} as GraphQLResolveInfo;
const parent = {} as Record<string, never>;

type CreateFn = (p: unknown, a: { inputs: unknown[] }, c: Context, i: GraphQLResolveInfo) => Promise<unknown>;
type UpdateFn = (p: unknown, a: { inputs: unknown[] }, c: Context, i: GraphQLResolveInfo) => Promise<unknown>;
type DeleteFn = (p: unknown, a: { ids: string[] }, c: Context, i: GraphQLResolveInfo) => Promise<unknown>;

const createLnkifies = createLnkifiesResolvers.Mutation!.createLnkifies as unknown as CreateFn;
const updateLnkifies = updateLnkifiesResolvers.Mutation!.updateLnkifies as unknown as UpdateFn;
const deleteLnkifies = deleteLnkifiesResolvers.Mutation!.deleteLnkifies as unknown as DeleteFn;

interface ItemResult { index: number; ok: boolean; error?: string; lnkify?: LnkifyRow }

void describe("createLnkifies (real resolver)", () => {
  void it("creates valid links and persists them", async () => {
    const { store, prisma } = makePrisma();
    const ctx = makeCtx(prisma, "user-1");
    const results = (await createLnkifies(parent, {
      inputs: [
        { target: "https://a.example.com", lnkify: "alpha", enableTracking: true },
        { target: "https://b.example.com", lnkify: "bravo" },
      ],
    }, ctx, info)) as ItemResult[];

    assert.equal(results.length, 2);
    assert.ok(results.every((r) => r.ok));
    assert.equal(store.length, 2);
  });

  void it("returns a per-item conflict for a duplicate custom slug (others still succeed)", async () => {
    const { store, prisma } = makePrisma([
      { id: "lnk_0", lnkify: "taken", target: "https://x", userId: "user-1", title: null, enableTracking: false, domainId: null, hitCount: 0, rules: null },
    ]);
    const ctx = makeCtx(prisma, "user-1");
    const results = (await createLnkifies(parent, {
      inputs: [
        { target: "https://a.example.com", lnkify: "taken" },
        { target: "https://b.example.com", lnkify: "fresh" },
      ],
    }, ctx, info)) as ItemResult[];

    assert.equal(results[0]!.ok, false);
    assert.ok(results[0]!.error!.includes("already exists"));
    assert.equal(results[1]!.ok, true);
    assert.equal(store.length, 2); // only the fresh one added
  });

  void it("rejects an invalid target before any write", async () => {
    const { store, prisma } = makePrisma();
    const ctx = makeCtx(prisma, "user-1");
    const results = (await createLnkifies(parent, {
      inputs: [{ target: "javascript:alert(1)", lnkify: "evil" }],
    }, ctx, info)) as ItemResult[];

    assert.equal(results[0]!.ok, false);
    assert.equal(store.length, 0);
  });

  void it("rejects a batch larger than the cap", async () => {
    const { prisma } = makePrisma();
    const ctx = makeCtx(prisma, "user-1");
    const inputs = new Array(101).fill({ target: "https://example.com" });
    await assert.rejects(() => createLnkifies(parent, { inputs }, ctx, info), /Batch too large/);
  });
});

void describe("updateLnkifies (real resolver)", () => {
  void it("scopes updates to the owner (count 0 for another user's link)", async () => {
    const { store, prisma } = makePrisma([
      { id: "lnk_0", lnkify: "mine", target: "https://old", userId: "owner", title: null, enableTracking: false, domainId: null, hitCount: 0, rules: null },
    ]);

    const owned = (await updateLnkifies(parent, { inputs: [{ id: "lnk_0", target: "https://new.example.com" }] }, makeCtx(prisma, "owner"), info)) as ItemResult[];
    assert.equal(owned[0]!.ok, true);
    assert.equal(store[0]!.target, "https://new.example.com");

    const notOwned = (await updateLnkifies(parent, { inputs: [{ id: "lnk_0", target: "https://hijack.example.com" }] }, makeCtx(prisma, "attacker"), info)) as ItemResult[];
    assert.equal(notOwned[0]!.ok, false);
    assert.equal(store[0]!.target, "https://new.example.com"); // unchanged
  });
});

void describe("deleteLnkifies (real resolver)", () => {
  void it("deletes only the caller's own links", async () => {
    const { store, prisma } = makePrisma([
      { id: "lnk_0", lnkify: "a", target: "https://a", userId: "owner", title: null, enableTracking: false, domainId: null, hitCount: 0, rules: null },
    ]);

    const wrong = (await deleteLnkifies(parent, { ids: ["lnk_0"] }, makeCtx(prisma, "attacker"), info)) as ItemResult[];
    assert.equal(wrong[0]!.ok, false);
    assert.equal(store.length, 1);

    const right = (await deleteLnkifies(parent, { ids: ["lnk_0"] }, makeCtx(prisma, "owner"), info)) as ItemResult[];
    assert.equal(right[0]!.ok, true);
    assert.equal(store.length, 0);
  });
});
