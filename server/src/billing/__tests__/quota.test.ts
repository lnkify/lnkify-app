import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import type { Redis } from "ioredis";
import type { PrismaClient } from "@prisma/client";
import type Stripe from "stripe";
import {
  computePeriodAnchor,
  reserveQuota,
  releaseQuota,
  getOrCreateUsageMeter,
  loadSubscription,
  effectivePlan,
  getEntitlements,
  QuotaExceededError,
  isBillingEnforce,
  BILLING_GRACE_DAYS,
  type SubscriptionWithMeter,
} from "../quota";
import { __setStripeForTest } from "../stripe";
import { getRefillPack, __setPricingSnapshotForTest } from "../pricingCache";

// Link quotas and refill packs come from the DB pricing catalog via the cache.
// Seed the in-memory snapshot with the canonical values so getEntitlements()
// (monthlyLinkQuota) and getRefillPack() resolve without a DB.
__setPricingSnapshotForTest({
  refills: {
    FREE: { links: 0, cents: 0, display: "$0" },
    STARTER: { links: 500, cents: 449, display: "$4.49" },
    PRO: { links: 1250, cents: 649, display: "$6.49" },
  },
  linkQuota: { FREE: 25, STARTER: 1000, PRO: 7500 },
});
const REFILL_PACKS = {
  FREE: getRefillPack("FREE"),
  STARTER: getRefillPack("STARTER"),
  PRO: getRefillPack("PRO"),
};

// ---------------------------------------------------------------------------
// Test doubles (fake-redis stub pattern, mirroring redisIdempotencyAdapter.test.ts)
// ---------------------------------------------------------------------------

function makeFakeRedis(): { redis: Redis; store: Map<string, number> } {
  const store = new Map<string, number>();
  const fake = {
    set(key: string, value: string, ...args: unknown[]): Promise<"OK" | null> {
      const nx = args.includes("NX");
      if (nx && store.has(key)) return Promise.resolve(null);
      store.set(key, Number(value));
      return Promise.resolve("OK");
    },
    get(key: string): Promise<string | null> {
      return Promise.resolve(store.has(key) ? String(store.get(key)) : null);
    },
    incrby(key: string, n: number): Promise<number> {
      const next = (store.get(key) ?? 0) + n;
      store.set(key, next);
      return Promise.resolve(next);
    },
    decrby(key: string, n: number): Promise<number> {
      const next = (store.get(key) ?? 0) - n;
      store.set(key, next);
      return Promise.resolve(next);
    },
    // Emulates the floored-release Lua (RELEASE_LUA) used by quota.ts: decrement,
    // clamping the counter at zero so over-release can't go negative.
    eval(_script: string, _numkeys: number, key: string, arg: string): Promise<number> {
      const next = Math.max(0, (store.get(key) ?? 0) - Number(arg));
      store.set(key, next);
      return Promise.resolve(next);
    },
    del(key: string): Promise<number> {
      return Promise.resolve(store.delete(key) ? 1 : 0);
    },
  };
  return { redis: fake as unknown as Redis, store };
}

interface MeterRow {
  id: string;
  subscriptionId: string;
  periodStart: Date;
  periodEnd: Date;
  linksCreated: number;
  refillLinks: number;
  refillCount: number;
  autoRefillSpent: number;
}

interface IncDec { increment?: number; decrement?: number }

function applyNum(current: number, v: number | IncDec | undefined): number {
  if (v === undefined) return current;
  if (typeof v === "number") return v;
  if (v.increment !== undefined) return current + v.increment;
  if (v.decrement !== undefined) return current - v.decrement;
  return current;
}

// In-memory Prisma double covering only the usageMeter ops quota.ts uses.
function makeFakePrisma(rows: MeterRow[]): { prisma: PrismaClient; rows: MeterRow[] } {
  let seq = rows.length;
  const usageMeter = {
    findUnique(args: { where: { subscriptionId_periodStart?: { subscriptionId: string; periodStart: Date } } }): Promise<MeterRow | null> {
      const w = args.where.subscriptionId_periodStart;
      if (!w) return Promise.resolve(null);
      const found = rows.find((r) => r.subscriptionId === w.subscriptionId && r.periodStart.getTime() === w.periodStart.getTime());
      // Return a copy so callers' local mutations don't alias the stored row
      // (real Prisma hydrates a fresh object per query).
      return Promise.resolve(found ? { ...found } : null);
    },
    create(args: { data: { subscriptionId: string; periodStart: Date; periodEnd: Date } }): Promise<MeterRow> {
      const row: MeterRow = {
        id: `meter_${++seq}`,
        subscriptionId: args.data.subscriptionId,
        periodStart: args.data.periodStart,
        periodEnd: args.data.periodEnd,
        linksCreated: 0,
        refillLinks: 0,
        refillCount: 0,
        autoRefillSpent: 0,
      };
      rows.push(row);
      return Promise.resolve({ ...row });
    },
    update(args: { where: { id?: string; subscriptionId_periodStart?: { subscriptionId: string; periodStart: Date } }; data: Record<string, number | IncDec> }): Promise<MeterRow> {
      const row = findRow(args.where);
      if (!row) return Promise.reject(new Error("meter not found"));
      mutate(row, args.data);
      return Promise.resolve(row);
    },
    updateMany(args: { where: { id?: string; refillCount?: number }; data: Record<string, number | IncDec> }): Promise<{ count: number }> {
      const row = rows.find((r) => (args.where.id === undefined || r.id === args.where.id) && (args.where.refillCount === undefined || r.refillCount === args.where.refillCount));
      if (!row) return Promise.resolve({ count: 0 });
      mutate(row, args.data);
      return Promise.resolve({ count: 1 });
    },
  };
  function findRow(where: { id?: string; subscriptionId_periodStart?: { subscriptionId: string; periodStart: Date } }): MeterRow | undefined {
    if (where.id) return rows.find((r) => r.id === where.id);
    const w = where.subscriptionId_periodStart;
    if (w) return rows.find((r) => r.subscriptionId === w.subscriptionId && r.periodStart.getTime() === w.periodStart.getTime());
    return undefined;
  }
  function mutate(row: MeterRow, data: Record<string, number | IncDec>): void {
    if ("linksCreated" in data) row.linksCreated = applyNum(row.linksCreated, data.linksCreated);
    if ("refillLinks" in data) row.refillLinks = applyNum(row.refillLinks, data.refillLinks);
    if ("refillCount" in data) row.refillCount = applyNum(row.refillCount, data.refillCount);
    if ("autoRefillSpent" in data) row.autoRefillSpent = applyNum(row.autoRefillSpent, data.autoRefillSpent);
  }
  const $executeRaw = (strings: TemplateStringsArray, ...values: unknown[]): Promise<number> => {
    const sql = strings.join("?");
    if (sql.includes('UPDATE "UsageMeter"') && sql.includes('"linksCreated"')) {
      const setValue = values[0] as number;
      const meterId = values[1] as string;
      const guardValue = values[2] as number;
      const row = rows.find(r => r.id === meterId);
      if (row && row.linksCreated < guardValue) {
        row.linksCreated = setValue;
      }
    }
    return Promise.resolve(1);
  };
  return { prisma: { usageMeter, $executeRaw } as unknown as PrismaClient, rows };
}

interface ChargeCall { idempotencyKey: string; cents: number }

// Fake Stripe whose paymentIntents.create records calls and can simulate card errors.
function makeFakeStripe(behavior: { fail?: boolean; calls: ChargeCall[] }): Stripe {
  return {
    paymentIntents: {
      create(params: { amount: number }, opts: { idempotencyKey: string }): Promise<Stripe.PaymentIntent> {
        behavior.calls.push({ idempotencyKey: opts.idempotencyKey, cents: params.amount });
        if (behavior.fail) {
          const err = new Error("authentication_required") as Error & { code: string };
          err.code = "authentication_required";
          return Promise.reject(err);
        }
        return Promise.resolve({ id: `pi_${behavior.calls.length}`, status: "succeeded" } as unknown as Stripe.PaymentIntent);
      },
    },
  } as unknown as Stripe;
}

function makeSub(overrides: Partial<SubscriptionWithMeter> = {}): SubscriptionWithMeter {
  const { start, end } = computePeriodAnchor(1);
  return {
    id: "sub_1",
    userId: "user_1",
    plan: "STARTER",
    status: "ACTIVE",
    anchorDay: 1,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    stripeCustomerId: "cus_1",
    stripeSubscriptionId: "sub_stripe_1",
    usageMeters: [{ periodStart: start, periodEnd: end, linksCreated: 0, refillLinks: 0, refillCount: 0, autoRefillSpent: 0 }],
    autoRefill: { enabled: true, thresholdPercent: 20, refillPackLinks: 500, maxMonthlySpend: 10000 },
    ...overrides,
  };
}

function first<T>(arr: T[]): T {
  const v = arr[0];
  if (v === undefined) throw new Error("expected at least one element");
  return v;
}

function makeMeterRow(linksCreated: number, refillLinks = 0, refillCount = 0, autoRefillSpent = 0): MeterRow {
  const { start, end } = computePeriodAnchor(1);
  return {
    id: "meter_1",
    subscriptionId: "sub_1",
    periodStart: start,
    periodEnd: end,
    linksCreated,
    refillLinks,
    refillCount,
    autoRefillSpent,
  };
}

void describe("quota", () => {
  void describe("computePeriodAnchor", () => {
    void it("returns valid period for anchor day 1", () => {
      const { start, end } = computePeriodAnchor(1);
      assert.ok(start instanceof Date);
      assert.ok(end instanceof Date);
      assert.equal(start.getUTCDate(), 1);
      assert.ok(end > start);
    });

    void it("clamps anchor day to 28", () => {
      const { start } = computePeriodAnchor(31);
      assert.ok(start.getUTCDate() <= 28);
    });

    void it("period end is one month after start", () => {
      const { start, end } = computePeriodAnchor(15);
      const diffMs = end.getTime() - start.getTime();
      const diffDays = diffMs / 86400000;
      assert.ok(diffDays >= 28 && diffDays <= 31);
    });

    void it("handles anchor day 15: start date has day 15", () => {
      const { start } = computePeriodAnchor(15);
      assert.equal(start.getUTCDate(), 15);
    });

    void it("handles anchor day 28: start date has day 28", () => {
      const { start } = computePeriodAnchor(28);
      assert.equal(start.getUTCDate(), 28);
    });

    void it("period end is exactly one calendar month after start", () => {
      const { start, end } = computePeriodAnchor(10);
      const nextMonth = (start.getUTCMonth() + 1) % 12;
      assert.equal(end.getUTCMonth(), nextMonth);
      assert.equal(end.getUTCDate(), 10);
    });

    void it("period start does not exceed current date", () => {
      const { start } = computePeriodAnchor(1);
      const now = new Date();
      assert.ok(start.getTime() <= now.getTime());
    });

    void it("month boundary: anchor before today in month gives current month start", () => {
      const now = new Date();
      const currentDay = now.getUTCDate();
      if (currentDay > 1) {
        const { start } = computePeriodAnchor(1);
        assert.equal(start.getUTCMonth(), now.getUTCMonth());
        assert.equal(start.getUTCFullYear(), now.getUTCFullYear());
      }
    });
  });

  void describe("structural exports", () => {
    void it("reserveQuota is a function with 4 parameters", () => {
      assert.equal(typeof reserveQuota, "function");
      assert.equal(reserveQuota.length, 4);
    });

    void it("releaseQuota is a function with 4 parameters", () => {
      assert.equal(typeof releaseQuota, "function");
      assert.equal(releaseQuota.length, 4);
    });

    void it("getOrCreateUsageMeter is a function with 3 parameters", () => {
      assert.equal(typeof getOrCreateUsageMeter, "function");
      assert.equal(getOrCreateUsageMeter.length, 3);
    });

    void it("loadSubscription is a function with 2 parameters", () => {
      assert.equal(typeof loadSubscription, "function");
      assert.equal(loadSubscription.length, 2);
    });

    void it("QuotaExceededError is a class with code property", () => {
      const err = new QuotaExceededError("test");
      assert.ok(err instanceof Error);
      assert.equal(err.name, "QuotaExceededError");
      assert.equal(err.code, "QUOTA_EXCEEDED");
    });

    void it("isBillingEnforce is a function that returns a boolean", () => {
      assert.equal(typeof isBillingEnforce, "function");
      assert.equal(typeof isBillingEnforce(), "boolean");
    });

    void it("BILLING_GRACE_DAYS is a number", () => {
      assert.equal(typeof BILLING_GRACE_DAYS, "number");
      assert.ok(BILLING_GRACE_DAYS >= 0);
    });

    void it("effectivePlan is a function with 1 parameter", () => {
      assert.equal(typeof effectivePlan, "function");
      assert.equal(effectivePlan.length, 1);
    });

    void it("getEntitlements is a function with 1 parameter", () => {
      assert.equal(typeof getEntitlements, "function");
      assert.equal(getEntitlements.length, 1);
    });
  });

  void describe("effectivePlan edge cases", () => {
    void it("returns FREE for null-like unhandled statuses", () => {
      assert.equal(
        effectivePlan({ plan: "PRO", status: "INCOMPLETE", currentPeriodEnd: null }),
        "FREE",
      );
      assert.equal(
        effectivePlan({ plan: "STARTER", status: "INCOMPLETE_EXPIRED", currentPeriodEnd: null }),
        "FREE",
      );
      assert.equal(
        effectivePlan({ plan: "PRO", status: "PAUSED", currentPeriodEnd: null }),
        "FREE",
      );
    });
  });

  void describe("getEntitlements", () => {
    void it("returns FREE entitlements for PAUSED status", () => {
      const ents = getEntitlements({ plan: "STARTER", status: "PAUSED", currentPeriodEnd: null });
      assert.equal(ents.monthlyLinkQuota, 25);
      assert.equal(ents.customDomains, 0);
    });

    void it("returns FREE entitlements for INCOMPLETE status", () => {
      const ents = getEntitlements({ plan: "PRO", status: "INCOMPLETE", currentPeriodEnd: null });
      assert.equal(ents.monthlyLinkQuota, 25);
    });
  });

  void describe("annual subscriber monthly reset", () => {
    void it("computePeriodAnchor gives monthly window for annual subscriber", () => {
      const anchorDay = 15;
      const { start, end } = computePeriodAnchor(anchorDay);

      const diffMs = end.getTime() - start.getTime();
      const diffDays = diffMs / 86400000;
      assert.ok(diffDays >= 28 && diffDays <= 31, "period should be ~1 month, not a year");
      assert.ok(diffDays < 40, "period should not exceed a month");

      const startMonth = start.getUTCMonth();
      const endMonth = end.getUTCMonth();
      assert.equal((startMonth + 1) % 12, endMonth, "end month should be one month after start");
    });
  });

  void describe("free-tier anchor reset", () => {
    void it("computePeriodAnchor uses correct anchor day for free users", () => {
      const signupDay = new Date("2024-03-10").getUTCDate();
      assert.equal(signupDay, 10);

      const { start } = computePeriodAnchor(signupDay);
      assert.equal(start.getUTCDate(), signupDay);
    });

    void it("computePeriodAnchor clamps free user anchor to 28", () => {
      const signupDay31 = 31;
      const { start } = computePeriodAnchor(signupDay31);
      assert.equal(start.getUTCDate(), 28);
    });
  });

  void describe("auto-refill charging & write-through (BILLING_ENFORCE)", () => {
    const prevEnforce = process.env.BILLING_ENFORCE;

    beforeEach(() => {
      process.env.BILLING_ENFORCE = "true";
    });
    afterEach(() => {
      if (prevEnforce === undefined) delete process.env.BILLING_ENFORCE;
      else process.env.BILLING_ENFORCE = prevEnforce;
      __setStripeForTest(undefined);
    });

    void it("over-quota create triggers a charge and credits exactly once", async () => {
      assert.equal(isBillingEnforce(), true);
      const calls: ChargeCall[] = [];
      __setStripeForTest(makeFakeStripe({ calls }));

      // STARTER quota=1000; seed 1000 created so reserving 1 → 1001 (over-allowance).
      // available is <=0 so the proactive branch is skipped; the over-allowance
      // second refill path charges at seq 0.
      const { prisma, rows } = makeFakePrisma([makeMeterRow(1000)]);
      const { redis } = makeFakeRedis();
      const sub = makeSub();

      const result = await reserveQuota(prisma, redis, sub, 1);

      assert.equal(result.allowed, true, "refill should cover the create");
      assert.equal(calls.length, 1, "exactly one off-session charge");
      assert.equal(first(calls).cents, REFILL_PACKS.STARTER.cents);
      // Idempotency key uses seq = refillCount at charge time (0).
      assert.ok(first(calls).idempotencyKey.startsWith("refill:sub_1:"), first(calls).idempotencyKey);
      assert.ok(first(calls).idempotencyKey.endsWith(":0"), first(calls).idempotencyKey);

      const meter = first(rows);
      assert.equal(meter.refillLinks, REFILL_PACKS.STARTER.links, "credited links once");
      assert.equal(meter.refillCount, 1, "seq advanced once");
      assert.equal(meter.autoRefillSpent, REFILL_PACKS.STARTER.cents, "spend recorded once");
      assert.equal(result.allowance, 1000 + REFILL_PACKS.STARTER.links);
    });

    void it("SCA / card error credits nothing and rejects (QUOTA_EXCEEDED fall-through)", async () => {
      const calls: ChargeCall[] = [];
      __setStripeForTest(makeFakeStripe({ fail: true, calls }));

      const { prisma, rows } = makeFakePrisma([makeMeterRow(1000)]);
      const { redis } = makeFakeRedis();
      const sub = makeSub();

      const result = await reserveQuota(prisma, redis, sub, 1);

      assert.equal(result.allowed, false, "create must be rejected");
      assert.equal(calls.length, 1, "charge attempted");
      assert.equal(first(rows).refillLinks, 0, "no links credited on card error");
      assert.equal(first(rows).refillCount, 0, "seq not advanced on card error");
      assert.equal(first(rows).autoRefillSpent, 0, "no spend recorded on card error");
    });

    void it("cap reached: does not charge", async () => {
      const calls: ChargeCall[] = [];
      __setStripeForTest(makeFakeStripe({ calls }));

      // autoRefillSpent already at cap so pack would exceed maxMonthlySpend.
      const { prisma, rows } = makeFakePrisma([makeMeterRow(1000, 0, 0, 10000)]);
      const { redis } = makeFakeRedis();
      const sub = makeSub({ autoRefill: { enabled: true, thresholdPercent: 20, refillPackLinks: 500, maxMonthlySpend: 10000 } });

      const result = await reserveQuota(prisma, redis, sub, 1);

      assert.equal(result.allowed, false);
      assert.equal(calls.length, 0, "no charge when cap reached");
      assert.equal(first(rows).refillLinks, 0);
    });

    void it("no stripe customer: does not charge or credit", async () => {
      const calls: ChargeCall[] = [];
      __setStripeForTest(makeFakeStripe({ calls }));

      const { prisma, rows } = makeFakePrisma([makeMeterRow(1000)]);
      const { redis } = makeFakeRedis();
      const sub = makeSub({ stripeCustomerId: null });

      const result = await reserveQuota(prisma, redis, sub, 1);

      assert.equal(result.allowed, false);
      assert.equal(calls.length, 0, "no charge without a stripe customer");
      assert.equal(first(rows).refillLinks, 0);
    });

    void it("in-call proactive refill no longer wrongly rejects", async () => {
      // Seed 900: reserve 1 → used 901 of 1000; available 99 (9.9% < 20%) so the
      // proactive branch at the top fires, credits 500, allowance recomputed → 1500.
      // used(901) <= 1500 so the over-allowance branch is NOT entered and the create
      // is allowed — the defect-2 fix (recompute allowance after refill).
      const calls: ChargeCall[] = [];
      __setStripeForTest(makeFakeStripe({ calls }));

      const { prisma, rows } = makeFakePrisma([makeMeterRow(900)]);
      const { redis } = makeFakeRedis();
      const sub = makeSub();

      const result = await reserveQuota(prisma, redis, sub, 1);

      assert.equal(result.allowed, true, "just-granted refill must cover the create");
      assert.equal(result.used, 901);
      assert.equal(result.allowance, 1500);
      // Only one refill happened (the proactive one); the over-allowance second
      // tryAutoRefill must not run / double-charge.
      assert.equal(calls.length, 1, "exactly one refill, not two");
      assert.equal(first(rows).refillCount, 1);
    });

    void it("write-through reconcile persists `used` to UsageMeter (redis path)", async () => {
      __setStripeForTest(null);
      const { prisma, rows } = makeFakePrisma([makeMeterRow(10)]);
      const { redis, store } = makeFakeRedis();
      const sub = makeSub({ autoRefill: null });

      const result = await reserveQuota(prisma, redis, sub, 5);

      assert.equal(result.allowed, true);
      assert.equal(result.used, 15, "redis counter seeded from meter (10) + 5");
      assert.equal(first(rows).linksCreated, 15, "write-through persisted used to Postgres");
      const key = Array.from(store.keys()).find((k) => k.startsWith("usage:sub_1:"));
      assert.ok(key && store.get(key) === 15, "redis counter matches reconciled value");
    });

    void it("postgres-fallback path persists `used` without redis", async () => {
      __setStripeForTest(null);
      const { prisma, rows } = makeFakePrisma([makeMeterRow(40)]);
      const sub = makeSub({ autoRefill: null });

      const result = await reserveQuota(prisma, null, sub, 3);

      assert.equal(result.allowed, true);
      assert.equal(result.used, 43);
      assert.equal(first(rows).linksCreated, 43, "Postgres counter incremented atomically");
    });
  });

});
