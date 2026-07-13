import { describe, it } from "node:test";
import assert from "node:assert";

process.env.JWT_SECRET = "test-jwt-secret00000000000000000";
process.env.APIKEY_PEPPER = "test-pepper000000000000000000000";
process.env.DATABASE_URL = "postgresql://test";

import type { PrismaClient } from "@prisma/client";
import type { SubscriptionStatus, Plan } from "@prisma/client";
import type { Context } from "../../../context";

import addDomainResolvers from "../addDomain/addDomain";
import verifyDomainResolvers from "../verifyDomain/verifyDomain";
import deleteDomainResolvers from "../deleteDomain/deleteDomain";
import { __setPricingSnapshotForTest } from "../../../billing/pricingCache";

// getEntitlements merges monthlyLinkQuota from the pricing cache; seed it so
// entitlement lookups (customDomains etc.) resolve without a DB.
__setPricingSnapshotForTest({ linkQuota: { FREE: 25, STARTER: 1000, PRO: 7500 } });

const hostnameRegex = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

interface DomainRow {
  id: string;
  userId: string;
  hostname: string;
  txtToken: string;
  verified: boolean;
  verifiedAt: Date | null;
  sslStatus: string;
  createdAt: Date;
}

interface StubStore {
  domains: DomainRow[];
  subscriptions: Array<{
    userId: string;
    plan: Plan;
    status: SubscriptionStatus;
    currentPeriodEnd: Date | null;
    anchorDay: number;
  }>;
}

function makeDomain(overrides: Partial<DomainRow> & { id: string; userId: string }): DomainRow {
  return {
    hostname: "example.com",
    txtToken: "lnkify-verify=test1234567890abcdef",
    verified: false,
    verifiedAt: null,
    sslStatus: "pending",
    createdAt: new Date(),
    ...overrides,
  };
}

function buildFakePrisma(store: StubStore) {
  return {
    domain: {
      findUnique: ({ where }: { where: { id?: string; hostname?: string; verified?: boolean } }) => {
        for (const d of store.domains) {
          if (where.id && d.id === where.id) return Promise.resolve(d);
          if (where.hostname && d.hostname === where.hostname) {
            if (where.verified === undefined || d.verified === where.verified) {
              return Promise.resolve(d);
            }
          }
        }
        return Promise.resolve(null);
      },
      create: ({ data }: { data: Record<string, unknown> }) => {
        const record: DomainRow = {
          id: `dom_${store.domains.length}`,
          userId: data.userId as string,
          hostname: data.hostname as string,
          txtToken: data.txtToken as string,
          verified: false,
          verifiedAt: null,
          sslStatus: "pending",
          createdAt: new Date(),
        };
        store.domains.push(record);
        return Promise.resolve(record);
      },
      count: ({ where }: { where: { userId: string } }) => {
        return Promise.resolve(store.domains.filter(d => d.userId === where.userId).length);
      },
      update: ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = store.domains.findIndex(d => d.id === where.id);
        if (idx === -1) throw new Error("Domain not found");
        store.domains[idx] = { ...store.domains[idx], ...data } as DomainRow;
        return Promise.resolve(store.domains[idx]);
      },
      delete: ({ where }: { where: { id: string } }) => {
        const idx = store.domains.findIndex(d => d.id === where.id);
        if (idx !== -1) store.domains.splice(idx, 1);
        return Promise.resolve(undefined);
      },
    },
    subscription: {
      findUnique: ({ where }: { where: { userId: string } }) => {
        const sub = store.subscriptions.find(s => s.userId === where.userId);
        return Promise.resolve(sub || null);
      },
    },
  } as unknown as PrismaClient;
}

function buildCtx(userId: string, store: StubStore, overrides: Partial<Context> = {}): Context {
  return {
    request: {} as Context["request"],
    prisma: buildFakePrisma(store),
    userId,
    apiKeyId: null,
    jti: null,
    getUserId: (_ctx: Context, _throwErrors?: boolean) => userId,
    rateLimitStore: {
      hit: () => Promise.resolve({ allowed: true, remaining: 100, resetAt: Date.now() + 60000 }),
    },
    redis: null,
    entitlements: null,
    ...overrides,
  };
}

async function resolveMutation(
  resolvers: { Mutation?: Record<string, (parent: unknown, args: never, ctx: Context) => unknown> },
  name: string,
  args: unknown,
  ctx: Context,
): Promise<unknown> {
  const fn = resolvers.Mutation?.[name];
  if (!fn) throw new Error(`Mutation ${name} not found`);
  const result = fn({}, args as never, ctx);
  return result instanceof Promise ? result : Promise.resolve(result);
}

void describe("hostname validation regex", () => {
  void it("accepts valid hostnames", () => {
    assert.ok(hostnameRegex.test("example.com"));
    assert.ok(hostnameRegex.test("sub.example.com"));
    assert.ok(hostnameRegex.test("my-domain.com"));
    assert.ok(hostnameRegex.test("a.co"));
    assert.ok(hostnameRegex.test("a-b-c.example.org"));
  });

  void it("rejects invalid hostnames", () => {
    assert.equal(hostnameRegex.test("-example.com"), false);
    assert.equal(hostnameRegex.test("example-.com"), false);
    assert.equal(hostnameRegex.test("example.com-"), false);
    assert.equal(hostnameRegex.test("example..com"), false);
    assert.equal(hostnameRegex.test(".example.com"), false);
    assert.equal(hostnameRegex.test("example"), false);
    assert.equal(hostnameRegex.test(""), false);
  });
});

void describe("addDomain resolver", () => {
  void it("exists as a Mutation", () => {
    assert.ok(addDomainResolvers.Mutation);
    assert.equal(typeof addDomainResolvers.Mutation.addDomain, "function");
  });

  void it("creates a domain with a txtToken", async () => {
    const store: StubStore = {
      domains: [],
      subscriptions: [
        { userId: "user-1", plan: "STARTER", status: "ACTIVE", currentPeriodEnd: null, anchorDay: 1 },
      ],
    };
    const ctx = buildCtx("user-1", store);

    const result = await resolveMutation(addDomainResolvers, "addDomain", { hostname: "example.com" }, ctx) as DomainRow;

    assert.ok(result);
    assert.equal(result.hostname, "example.com");
    assert.equal(result.userId, "user-1");
    assert.equal(result.verified, false);
    assert.equal(result.sslStatus, "pending");
    assert.ok(result.txtToken.startsWith("lnkify-verify="));
    assert.equal(result.txtToken.length, "lnkify-verify=".length + 24);
  });

  void it("throws for invalid hostname", async () => {
    const store: StubStore = {
      domains: [],
      subscriptions: [
        { userId: "user-1", plan: "STARTER", status: "ACTIVE", currentPeriodEnd: null, anchorDay: 1 },
      ],
    };
    const ctx = buildCtx("user-1", store);

    await assert.rejects(
      () => resolveMutation(addDomainResolvers, "addDomain", { hostname: "invalid" }, ctx),
      /Invalid domain hostname/,
    );
  });

  void it("throws when user lacks custom domain entitlement", async () => {
    const store: StubStore = {
      domains: [],
      subscriptions: [
        { userId: "user-1", plan: "FREE", status: "ACTIVE", currentPeriodEnd: null, anchorDay: 1 },
      ],
    };
    const ctx = buildCtx("user-1", store);

    await assert.rejects(
      () => resolveMutation(addDomainResolvers, "addDomain", { hostname: "example.com" }, ctx),
      /paid plan/,
    );
  });

  void it("throws when domain count exceeds entitlement", async () => {
    const store: StubStore = {
      domains: [
        makeDomain({ id: "d1", userId: "user-1", hostname: "already.example.com" }),
      ],
      subscriptions: [
        { userId: "user-1", plan: "STARTER", status: "ACTIVE", currentPeriodEnd: null, anchorDay: 1 },
      ],
    };
    const ctx = buildCtx("user-1", store);

    await assert.rejects(
      () => resolveMutation(addDomainResolvers, "addDomain", { hostname: "another.com" }, ctx),
      /limit of 1 custom domain/,
    );
  });
});

void describe("verifyDomain resolver", () => {
  void it("exists as a Mutation", () => {
    assert.ok(verifyDomainResolvers.Mutation);
    assert.equal(typeof verifyDomainResolvers.Mutation.verifyDomain, "function");
  });

  void it("throws when domain is not found", async () => {
    const store: StubStore = {
      domains: [],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", store);

    await assert.rejects(
      () => resolveMutation(verifyDomainResolvers, "verifyDomain", { id: "nonexistent" }, ctx),
      /Domain not found/,
    );
  });

  void it("throws when user does not own the domain", async () => {
    const store: StubStore = {
      domains: [
        makeDomain({ id: "d1", userId: "user-2", hostname: "other.com" }),
      ],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", store);

    await assert.rejects(
      () => resolveMutation(verifyDomainResolvers, "verifyDomain", { id: "d1" }, ctx),
      /Not authorized/,
    );
  });

  void it("returns domain immediately if already verified", async () => {
    const store: StubStore = {
      domains: [
        makeDomain({ id: "d1", userId: "user-1", hostname: "verified.com", verified: true, verifiedAt: new Date() }),
      ],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", store);

    const result = await resolveMutation(verifyDomainResolvers, "verifyDomain", { id: "d1" }, ctx) as DomainRow;
    assert.equal(result.verified, true);
  });
});

void describe("deleteDomain resolver", () => {
  void it("exists as a Mutation", () => {
    assert.ok(deleteDomainResolvers.Mutation);
    assert.equal(typeof deleteDomainResolvers.Mutation.deleteDomain, "function");
  });

  void it("deletes the domain when user owns it", async () => {
    const store: StubStore = {
      domains: [
        makeDomain({ id: "d1", userId: "user-1", hostname: "todelete.com" }),
      ],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", store);

    const result = await resolveMutation(deleteDomainResolvers, "deleteDomain", { id: "d1" }, ctx);
    assert.equal(result, true);
    assert.equal(store.domains.length, 0);
  });

  void it("throws when user does not own the domain", async () => {
    const store: StubStore = {
      domains: [
        makeDomain({ id: "d1", userId: "user-2", hostname: "others.com" }),
      ],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", store);

    await assert.rejects(
      () => resolveMutation(deleteDomainResolvers, "deleteDomain", { id: "d1" }, ctx),
      /Not authorized/,
    );
    assert.equal(store.domains.length, 1);
  });

  void it("throws when domain does not exist", async () => {
    const store: StubStore = {
      domains: [],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", store);

    await assert.rejects(
      () => resolveMutation(deleteDomainResolvers, "deleteDomain", { id: "missing" }, ctx),
      /Domain not found/,
    );
  });
});
