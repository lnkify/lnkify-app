import type { Plan, PrismaClient } from "@prisma/client";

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

/** Load all pricing rows from the DB into an in-memory snapshot. */
export async function loadPricingCache(prisma: PrismaClient): Promise<void> {
  const [plans, refills] = await Promise.all([
    prisma.pricingPlan.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }] }),
    prisma.refillPack.findMany({ where: { active: true } }),
  ]);

  const refillMap: Record<Plan, RefillPackData> = {
    FREE: FREE_REFILL,
    STARTER: FREE_REFILL,
    PRO: FREE_REFILL,
  };
  for (const r of refills) {
    refillMap[r.plan] = {
      links: r.links,
      cents: r.cents,
      display: r.display,
      priceId: r.stripePriceId ?? undefined,
    };
  }

  const linkQuota: Record<Plan, number> = { FREE: 0, STARTER: 0, PRO: 0 };
  const byPriceId = new Map<string, Plan>();
  const allowedPriceIds = new Set<string>();

  const mapped: BillingPlanPrice[] = plans.map((p) => {
    // monthly & annual rows of a plan share the same link quota — last write wins.
    linkQuota[p.plan] = p.linkQuota;
    if (p.stripePriceId) {
      byPriceId.set(p.stripePriceId, p.plan);
      allowedPriceIds.add(p.stripePriceId);
    }
    return {
      plan: p.plan,
      interval: p.interval === "ANNUAL" ? "annual" : "monthly",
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
    };
  });

  snapshot = { plans: mapped, refills: refillMap, linkQuota, byPriceId, allowedPriceIds };
}

/** Periodically refresh the snapshot so DB pricing edits appear without a restart. */
export function startPricingRefresh(prisma: PrismaClient, ttlMs = 300_000): void {
  if (timer) return;
  timer = setInterval(() => {
    void loadPricingCache(prisma).catch(() => {
      /* keep serving the last good snapshot on a transient DB blip */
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
