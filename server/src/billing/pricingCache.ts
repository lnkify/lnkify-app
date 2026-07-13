import type { PrismaClient } from "@prisma/client";
import { Plan } from "@prisma/client";
import { logger } from "../utils/logger";

// Shape emitted to the `plans` GraphQL resolver and /plans.json. Kept identical
// to the old prices.ts `BillingPlanPrice` so downstream mapping is unchanged.
export interface BillingPlanPrice {
  plan: Plan;
  interval: "monthly" | "annual";
  priceId: string | undefined;
  amountCents: number;
  displayPrice: string;
  displayPerMonth: string;
  yearlyTotal?: string | undefined;
  links: number;
  description: string;
  features: string[];
  badge?: string | null | undefined;
  highlight?: boolean | undefined;
}

export interface RefillPackData {
  links: number;
  cents: number;
  display: string;
  priceId?: string | undefined;
}

interface Snapshot {
  plans: BillingPlanPrice[];
  refills: Record<Plan, RefillPackData>;
  linkQuota: Record<Plan, number>;
  byPriceId: Map<string, Plan>;
  allowedPriceIds: Set<string>;
}

const FREE_REFILL: RefillPackData = { links: 0, cents: 0, display: "$0" };

let snapshot: Snapshot | null = null;
let timer: NodeJS.Timeout | null = null;

/**
 * Load all pricing rows from the DB into an in-memory snapshot.
 *
 * `active` governs SALEABILITY only: inactive rows are excluded from the
 * public plans list and the checkout allow-list, but their link quotas and
 * Stripe price-id mappings stay loaded so EXISTING subscribers on a retired
 * plan keep their entitlements and their webhooks keep resolving.
 *
 * Throws when the catalog is incomplete (a plan with no rows at all) so a
 * missing seed fails the boot loudly instead of silently zeroing quotas.
 */
export async function loadPricingCache(prisma: PrismaClient): Promise<void> {
  const [allPlans, refills] = await Promise.all([
    prisma.pricingPlan.findMany({ orderBy: [{ sortOrder: "asc" }] }),
    prisma.refillPack.findMany(),
  ]);

  // Fail fast on an incomplete catalog: every Plan must have at least one row
  // (active or not) or quota lookups would silently become 0.
  for (const plan of Object.values(Plan)) {
    if (!allPlans.some((p) => p.plan === plan)) {
      throw new Error(`Pricing catalog incomplete: no PricingPlan rows for ${plan} — run the seed`);
    }
  }

  const refillMap: Record<Plan, RefillPackData> = {
    FREE: FREE_REFILL,
    STARTER: FREE_REFILL,
    PRO: FREE_REFILL,
  };
  for (const r of refills) {
    if (!r.active) continue; // deactivating a pack is a deliberate "stop selling refills"
    refillMap[r.plan] = {
      links: r.links,
      cents: r.cents,
      display: r.display,
      priceId: r.stripePriceId ?? undefined,
    };
  }
  for (const plan of [Plan.STARTER, Plan.PRO]) {
    if (refillMap[plan].links === 0) {
      logger.warn({ plan }, "no active RefillPack row — auto-refill is disabled for this plan");
    }
  }

  // Quotas and price-id → plan mapping come from ALL rows (incl. inactive).
  // Quota prefers the MONTHLY row when monthly/annual diverge.
  const linkQuota: Record<Plan, number> = { FREE: 0, STARTER: 0, PRO: 0 };
  const byPriceId = new Map<string, Plan>();
  const allowedPriceIds = new Set<string>();
  const quotaSeen: Partial<Record<Plan, number>> = {};

  for (const p of allPlans) {
    if (quotaSeen[p.plan] !== undefined && quotaSeen[p.plan] !== p.linkQuota) {
      logger.warn(
        { plan: p.plan, monthly: quotaSeen[p.plan], other: p.linkQuota },
        "PricingPlan rows for one plan disagree on linkQuota — using the MONTHLY row's value",
      );
    }
    if (p.interval === "MONTHLY" || quotaSeen[p.plan] === undefined) {
      linkQuota[p.plan] = p.linkQuota;
      if (p.interval === "MONTHLY") quotaSeen[p.plan] = p.linkQuota;
    }
    if (p.stripePriceId) {
      byPriceId.set(p.stripePriceId, p.plan);
      if (p.active) allowedPriceIds.add(p.stripePriceId); // only saleable prices are checkout-able
    }
  }

  const mapped: BillingPlanPrice[] = allPlans
    .filter((p) => p.active)
    .map((p) => ({
      plan: p.plan,
      interval: p.interval === "ANNUAL" ? ("annual" as const) : ("monthly" as const),
      priceId: p.stripePriceId ?? undefined,
      amountCents: p.amountCents,
      displayPrice: p.displayPrice,
      displayPerMonth: p.displayPerMonth,
      yearlyTotal: p.yearlyTotal ?? undefined,
      links: p.linkQuota,
      description: p.description,
      features: p.features,
      badge: p.badge,
      highlight: p.highlight,
    }));

  snapshot = { plans: mapped, refills: refillMap, linkQuota, byPriceId, allowedPriceIds };
}

/** Periodically refresh the snapshot so DB pricing edits appear without a restart. */
export function startPricingRefresh(prisma: PrismaClient, ttlMs = 300_000): void {
  if (timer) return;
  timer = setInterval(() => {
    void loadPricingCache(prisma).catch((err: unknown) => {
      // Keep serving the last good snapshot, but say so — a silently stale
      // catalog is exactly the failure mode this refactor exists to kill.
      logger.error({ err }, "pricing cache refresh failed — serving the previous snapshot");
    });
  }, ttlMs);
  timer.unref();
}

export async function refreshPricingCache(prisma: PrismaClient): Promise<void> {
  await loadPricingCache(prisma);
}

function snap(): Snapshot {
  if (!snapshot) {
    throw new Error("Pricing cache not loaded — call loadPricingCache() at boot");
  }
  return snapshot;
}

export function getBillingPlans(): BillingPlanPrice[] {
  return snap().plans;
}

export function getRefillPack(plan: Plan): RefillPackData {
  return snap().refills[plan];
}

export function getPlanLinkQuota(plan: Plan): number {
  return snap().linkQuota[plan];
}

export function planForPriceId(priceId: string | null): Plan | null {
  if (!priceId) return null;
  return snap().byPriceId.get(priceId) ?? null;
}

export function getAllowedPriceIds(): Set<string> {
  return snap().allowedPriceIds;
}

/** Test seam — inject a snapshot without touching the DB. */
export function __setPricingSnapshotForTest(partial: Partial<Snapshot>): void {
  snapshot = {
    plans: [],
    refills: { FREE: FREE_REFILL, STARTER: FREE_REFILL, PRO: FREE_REFILL },
    linkQuota: { FREE: 25, STARTER: 1000, PRO: 7500 },
    byPriceId: new Map(),
    allowedPriceIds: new Set(),
    ...partial,
  };
}
