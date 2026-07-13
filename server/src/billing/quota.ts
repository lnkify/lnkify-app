import { Plan, PrismaClient, SubscriptionStatus } from "@prisma/client";
import { Redis } from "ioredis";
import { PLAN_FEATURES, Entitlements } from "./entitlements";
import { getRefillPack, getPlanLinkQuota } from "./pricingCache";
import { getStripe, chargeRefillPack } from "./stripe";
import { env } from "../utils/env";
import crypto from "crypto";
import { logger } from "../utils/logger";

export const BILLING_GRACE_DAYS = env.BILLING_GRACE_DAYS;

export function isBillingEnforce(): boolean {
  return env.BILLING_ENFORCE;
}

// Reservation is via atomic INCRBY (each caller decides on its own unique
// post-increment value, so concurrent reserves cannot over-grant). Releases and
// rollbacks, however, are unconditional DECRBYs — and a double-release (or a
// rollback racing a reset) could drive the counter NEGATIVE, which would later
// over-grant. This floored decrement clamps at zero atomically.
const RELEASE_LUA = `
local v = redis.call('DECRBY', KEYS[1], ARGV[1])
if v < 0 then
  redis.call('SET', KEYS[1], '0', 'KEEPTTL')
  return 0
end
return v`;

async function redisRelease(redis: Redis, key: string, n: number): Promise<void> {
  await redis.eval(RELEASE_LUA, 1, key, n.toString());
}

export interface SubscriptionWithMeter {
  id: string;
  userId: string;
  plan: Plan;
  status: SubscriptionStatus;
  anchorDay: number;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  usageMeters: {
    periodStart: Date;
    periodEnd: Date;
    linksCreated: number;
    refillLinks: number;
    refillCount: number;
    autoRefillSpent: number;
  }[];
  autoRefill: {
    enabled: boolean;
    thresholdPercent: number;
    refillPackLinks: number;
    maxMonthlySpend: number;
  } | null;
}

export class QuotaExceededError extends Error {
  public code: string;
  constructor(message: string) {
    super(message);
    this.name = "QuotaExceededError";
    this.code = "QUOTA_EXCEEDED";
  }
}

export function effectivePlan(sub: { plan: Plan; status: SubscriptionStatus; currentPeriodEnd: Date | null }): Plan {
  if (sub.status === "ACTIVE" || sub.status === "TRIALING") return sub.plan;
  if (sub.status === "PAST_DUE") {
    if (sub.currentPeriodEnd) {
      const graceEnd = new Date(sub.currentPeriodEnd.getTime() + BILLING_GRACE_DAYS * 86400000);
      if (new Date() < graceEnd) return sub.plan;
    }
  }
  return "FREE";
}

export function getEntitlements(sub: { plan: Plan; status: SubscriptionStatus; currentPeriodEnd: Date | null }): Entitlements {
  const plan = effectivePlan(sub);
  return { ...PLAN_FEATURES[plan], monthlyLinkQuota: getPlanLinkQuota(plan) };
}

// Entitlements for a possibly-missing subscription. A null row means Free
// entitlements (not an unlimited bypass). Single source of truth for the
// `sub ? getEntitlements(sub) : PLANS.FREE` pattern used across auth, MCP, and
// the plan-gated GraphQL resolvers.
export function entitlementsOf(
  sub: { plan: Plan; status: SubscriptionStatus; currentPeriodEnd: Date | null } | null,
): Entitlements {
  return sub ? getEntitlements(sub) : { ...PLAN_FEATURES.FREE, monthlyLinkQuota: getPlanLinkQuota("FREE") };
}

export function computePeriodAnchor(anchorDay: number): { start: Date; end: Date } {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = Math.min(anchorDay, 28);

  let start = new Date(Date.UTC(year, month, day));
  if (start > now) {
    start = new Date(Date.UTC(year, month - 1, day));
  }

  const end = new Date(Date.UTC(
    start.getUTCFullYear(),
    start.getUTCMonth() + 1,
    Math.min(anchorDay, 28),
  ));

  return { start, end };
}

export async function getOrCreateUsageMeter(
  prisma: PrismaClient,
  subscriptionId: string,
  anchorDay: number,
): Promise<{ id: string; periodStart: Date; periodEnd: Date; linksCreated: number; refillLinks: number; refillCount: number; autoRefillSpent: number }> {
  const { start, end } = computePeriodAnchor(anchorDay);

  let meter = await prisma.usageMeter.findUnique({
    where: { subscriptionId_periodStart: { subscriptionId, periodStart: start } },
  });

  if (!meter) {
    meter = await prisma.usageMeter.create({
      data: { subscriptionId, periodStart: start, periodEnd: end },
    });
  }

  return meter;
}

export async function reserveQuota(
  prisma: PrismaClient,
  redis: Redis | null,
  subscription: SubscriptionWithMeter,
  n: number,
): Promise<{ allowed: boolean; used: number; allowance: number }> {
  if (!isBillingEnforce()) {
    const { start: _start } = computePeriodAnchor(subscription.anchorDay);
    void getOrCreateUsageMeter(prisma, subscription.id, subscription.anchorDay).catch(() => {});
    return { allowed: true, used: 0, allowance: 0 };
  }

  const { start, end } = computePeriodAnchor(subscription.anchorDay);
  const ent = getEntitlements(subscription);

  const meter = await getOrCreateUsageMeter(prisma, subscription.id, subscription.anchorDay);
  // `allowance` is recomputed against the meter's live `refillLinks` after any
  // successful in-call refill, so a just-granted refill is reflected before we
  // decide to reject (defect 2).
  let allowance = ent.monthlyLinkQuota + meter.refillLinks;

  let used: number;

  const usageKey = `usage:${subscription.id}:${start.toISOString().slice(0, 10)}`;

  if (redis) {
    await redis.set(usageKey, meter.linksCreated.toString(), "EX", Math.ceil((end.getTime() - Date.now()) / 1000) + 86400, "NX");
    used = await redis.incrby(usageKey, n);
  } else {
    const updated = await prisma.usageMeter.update({
      where: { subscriptionId_periodStart: { subscriptionId: subscription.id, periodStart: start } },
      data: { linksCreated: { increment: n } },
    });
    used = updated.linksCreated;
  }

  // §6: write-through reconcile of the current `used` value to UsageMeter.linksCreated.
  // Reliable (awaited), not fire-and-forget — the cold-key seed re-reads this row on a
  // Redis eviction/restart, so it must stay accurate or quota over-grants.
  async function reconcileUsed(value: number): Promise<void> {
    if (!redis) return; // Postgres path already wrote linksCreated atomically above.
    // Only move the DB value forward: concurrent reconcile calls race through
    // Redis INCRBY, so one caller may hold a stale value. A WHERE guard on
    // "linksCreated < value" ensures the DB never backtracks, keeping it safe
    // as the seed source on Redis cold-start.
    await prisma.$executeRaw`
      UPDATE "UsageMeter"
      SET "linksCreated" = ${value}
      WHERE id = ${meter.id} AND "linksCreated" < ${value}`;
  }

  // Proactive threshold-triggered refill at the top of the call. If it credits
  // refillLinks, recompute allowance so the over-allowance branch below doesn't
  // wrongly reject a create the just-granted refill covers (defect 2).
  if (subscription.autoRefill?.enabled && allowance > 0) {
    const available = allowance - used;
    if (available > 0 && (available / allowance) * 100 < subscription.autoRefill.thresholdPercent) {
      const proactive = await tryAutoRefill(prisma, redis, subscription, meter).catch(() => null);
      if (proactive) {
        meter.refillLinks += proactive.links;
        meter.refillCount += 1;
        allowance = ent.monthlyLinkQuota + meter.refillLinks;
      }
    }
  }

  if (used > allowance) {
    if (redis) {
      await redisRelease(redis, usageKey, n);
    } else {
      await prisma.usageMeter.update({
        where: { subscriptionId_periodStart: { subscriptionId: subscription.id, periodStart: start } },
        data: { linksCreated: { decrement: n } },
      });
    }

    const refillResult = await tryAutoRefill(prisma, redis, subscription, meter);
    if (refillResult) {
      meter.refillLinks += refillResult.links;
      meter.refillCount += 1;
      allowance = ent.monthlyLinkQuota + meter.refillLinks;
      if (used <= allowance) {
        // Re-apply the reservation we rolled back, then write through.
        if (redis) {
          used = await redis.incrby(usageKey, n);
        } else {
          const updated = await prisma.usageMeter.update({
            where: { subscriptionId_periodStart: { subscriptionId: subscription.id, periodStart: start } },
            data: { linksCreated: { increment: n } },
          });
          used = updated.linksCreated;
        }
        await reconcileUsed(used);
        return { allowed: true, used, allowance };
      }
    }

    return { allowed: false, used: used - n, allowance };
  }

  await reconcileUsed(used);

  return { allowed: true, used, allowance };
}

export async function releaseQuota(
  prisma: PrismaClient,
  redis: Redis | null,
  subscription: SubscriptionWithMeter,
  n: number,
): Promise<void> {
  if (!isBillingEnforce()) return;

  const { start } = computePeriodAnchor(subscription.anchorDay);

  if (redis) {
    const key = `usage:${subscription.id}:${start.toISOString().slice(0, 10)}`;
    await redisRelease(redis, key, n);
    await prisma.$executeRaw`
      UPDATE "UsageMeter"
      SET "linksCreated" = GREATEST(0, "linksCreated" - ${n})
      WHERE "subscriptionId" = ${subscription.id} AND "periodStart" = ${start}`.catch((err) => { logger.error({ err }, "releaseQuota DB decrement failed"); });
  } else {
    // Atomic floored decrement in a single statement. A read-modify-write
    // (Math.max(0, row.linksCreated - n)) would race concurrent releases and
    // lose decrements; GREATEST(...) clamps at zero without that window.
    await prisma.$executeRaw`
      UPDATE "UsageMeter"
      SET "linksCreated" = GREATEST(0, "linksCreated" - ${n})
      WHERE "subscriptionId" = ${subscription.id} AND "periodStart" = ${start}`;
  }
}

async function tryAutoRefill(
  prisma: PrismaClient,
  redis: Redis | null,
  subscription: SubscriptionWithMeter,
  meter: { id: string; periodStart: Date; periodEnd: Date; linksCreated: number; refillLinks: number; refillCount: number; autoRefillSpent: number },
): Promise<{ links: number } | null> {
  if (!subscription.autoRefill?.enabled) return null;
  if (subscription.autoRefill.maxMonthlySpend <= 0) return null;
  if (subscription.plan === "FREE") return null;

  const pack = getRefillPack(subscription.plan);
  if (pack.links === 0) return null;

  if (meter.autoRefillSpent + pack.cents > subscription.autoRefill.maxMonthlySpend) return null;

  const stripe = getStripe();
  if (!stripe || !subscription.stripeCustomerId) return null;
  const customerId = subscription.stripeCustomerId;

  const lockKey = `refill-lock:${subscription.id}`;
  const lockValue = crypto.randomUUID();
  if (redis) {
    const acquired = await redis.set(lockKey, lockValue, "EX", 30, "NX");
    if (!acquired) return null;
  }

  try {
    // `seq` is the refill ordinal within this period (§7). A retry of the Nth
    // refill reuses the same seq so Stripe dedupes the charge.
    const seq = meter.refillCount;
    const periodDate = meter.periodStart.toISOString().slice(0, 10);
    const idempotencyKey = `refill:${subscription.id}:${periodDate}:${seq}`;

    // Resolve an explicit card for the off-session charge — inside the lock so
    // only the winning contender pays the Stripe round-trips. Prefer the
    // SUBSCRIPTION's default payment method (the card that is actually billing
    // today — kept current by Stripe on portal card changes), then fall back to
    // the customer's invoice_settings default (mirrored at checkout, may go
    // stale after a card change).
    let paymentMethodId: string | undefined;
    try {
      if (subscription.stripeSubscriptionId) {
        const stripeSub = await stripe.subscriptions.retrieve(subscription.stripeSubscriptionId);
        const spm = stripeSub.default_payment_method;
        paymentMethodId = typeof spm === "string" ? spm : spm?.id ?? undefined;
      }
      if (!paymentMethodId) {
        const customer = await stripe.customers.retrieve(customerId);
        if (!("deleted" in customer && customer.deleted)) {
          const pm = customer.invoice_settings?.default_payment_method;
          paymentMethodId = typeof pm === "string" ? pm : pm?.id;
        }
      }
    } catch (err) {
      // Non-fatal: fall back to implicit resolution inside chargeRefillPack.
      logger.warn(
        { subId: subscription.id, err: err instanceof Error ? err.message : String(err) },
        "could not resolve default payment method for auto-refill",
      );
    }

    // Charge off-session FIRST. Only credit allowance after the charge succeeds.
    try {
      await chargeRefillPack({ stripe, customerId, cents: pack.cents, idempotencyKey, paymentMethodId });
    } catch (err) {
      // SCA (`authentication_required`) or any card error: do NOT credit links.
      // Stripe sends its own SCA/dunning emails; we build no mailer. The create
      // falls through to the normal QUOTA_EXCEEDED path.
      logger.warn(
        { subId: subscription.id, seq, err: err instanceof Error ? err.message : String(err) },
        "Auto-refill off-session charge failed — no links credited",
      );
      return null;
    }

    // Credit EXACTLY ONCE via atomic compare-and-set on refillCount (the seq):
    // a deduped/retried charge that two concurrent flows both observe cannot
    // double-credit, because only one CAS at this seq can win.
    const updated = await prisma.usageMeter.updateMany({
      where: { id: meter.id, refillCount: seq },
      data: {
        refillLinks: { increment: pack.links },
        autoRefillSpent: { increment: pack.cents },
        refillCount: seq + 1,
      },
    });

    if (updated.count === 0) return null;

    logger.info(
      { subId: subscription.id, seq, links: pack.links, cents: pack.cents },
      "Auto-refill charged and credited",
    );

    return { links: pack.links };
  } finally {
    if (redis) {
      const releaseLua = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end`;
      await redis.eval(releaseLua, 1, lockKey, lockValue).catch(() => {});
    }
  }
}

export async function proactiveRefill(
  prisma: PrismaClient,
  redis: Redis | null,
  subscription: SubscriptionWithMeter,
): Promise<void> {
  if (!subscription.autoRefill?.enabled) return;
  const meter = await getOrCreateUsageMeter(prisma, subscription.id, subscription.anchorDay);
  const ent = getEntitlements(subscription);
  const allowance = ent.monthlyLinkQuota + meter.refillLinks;
  if (allowance <= 0) return;

  let used = meter.linksCreated;
  if (redis) {
    const usageKey = `usage:${subscription.id}:${meter.periodStart.toISOString().slice(0, 10)}`;
    const redisVal = await redis.get(usageKey);
    if (redisVal !== null) {
      const parsed = parseInt(redisVal, 10) || 0;
      used = Math.max(used, parsed);
    }
  }

  const available = allowance - used;
  if (available <= 0) return;
  if ((available / allowance) * 100 >= subscription.autoRefill.thresholdPercent) return;
  await tryAutoRefill(prisma, redis, subscription, meter).catch(() => {});
}

export async function loadSubscription(
  prisma: PrismaClient,
  userId: string,
): Promise<SubscriptionWithMeter | null> {
  return prisma.subscription.findUnique({
    where: { userId },
    include: {
      usageMeters: { orderBy: { periodStart: "desc" }, take: 1 },
      autoRefill: true,
    },
  });
}
