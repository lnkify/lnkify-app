import type { PrismaClient } from "@prisma/client";
import { Plan, PricingInterval } from "@prisma/client";

// Canonical seed values — the current lnkify pricing. Used ONLY to create
// missing rows: the DB is the source of truth, so existing rows are never
// overwritten (operator edits and `stripe:sync`-written stripePriceId survive
// every restart). Exported so tests can pin these values.
export interface PlanSeed {
  plan: Plan;
  interval: PricingInterval;
  amountCents: number;
  displayPrice: string;
  displayPerMonth: string;
  yearlyTotal: string | null;
  linkQuota: number;
  description: string;
  features: string[];
  badge: string | null;
  highlight: boolean;
  sortOrder: number;
}

const STARTER_FEATURES = [
  "1,000 links/month",
  "API access",
  "MCP / AI-native tools",
  "1 custom domain",
  "12-month analytics",
  "Bulk operations (100)",
  "QR codes",
];

const PRO_FEATURES = [
  "7,500 links/month",
  "API access",
  "MCP / AI-native tools",
  "5 custom domains",
  "24-month analytics",
  "Bulk operations (500)",
  "QR codes",
];

export const PLAN_SEEDS: PlanSeed[] = [
  {
    plan: Plan.FREE,
    interval: PricingInterval.MONTHLY,
    amountCents: 0,
    displayPrice: "$0",
    displayPerMonth: "$0/mo",
    yearlyTotal: null,
    linkQuota: 25,
    description: "Get started with basic link shortening",
    features: ["25 links/month", "Basic analytics (90 days)", "QR codes"],
    badge: null,
    highlight: false,
    sortOrder: 0,
  },
  {
    plan: Plan.STARTER,
    interval: PricingInterval.MONTHLY,
    amountCents: 899,
    displayPrice: "$8.99",
    displayPerMonth: "$8.99/mo",
    yearlyTotal: "$89.99/yr",
    linkQuota: 1000,
    description: "For growing creators and small teams",
    features: STARTER_FEATURES,
    badge: "Most popular",
    highlight: true,
    sortOrder: 1,
  },
  {
    plan: Plan.STARTER,
    interval: PricingInterval.ANNUAL,
    amountCents: 8999,
    displayPrice: "$89.99",
    displayPerMonth: "$7.50/mo",
    yearlyTotal: "$89.99/yr",
    linkQuota: 1000,
    description: "For growing creators and small teams",
    features: [...STARTER_FEATURES, "2 months free"],
    badge: "Most popular",
    highlight: true,
    sortOrder: 2,
  },
  {
    plan: Plan.PRO,
    interval: PricingInterval.MONTHLY,
    amountCents: 3899,
    displayPrice: "$38.99",
    displayPerMonth: "$38.99/mo",
    yearlyTotal: "$389.99/yr",
    linkQuota: 7500,
    description: "For power users and businesses",
    features: PRO_FEATURES,
    badge: null,
    highlight: false,
    sortOrder: 3,
  },
  {
    plan: Plan.PRO,
    interval: PricingInterval.ANNUAL,
    amountCents: 38999,
    displayPrice: "$389.99",
    displayPerMonth: "$32.50/mo",
    yearlyTotal: "$389.99/yr",
    linkQuota: 7500,
    description: "For power users and businesses",
    features: [...PRO_FEATURES, "2 months free"],
    badge: null,
    highlight: false,
    sortOrder: 4,
  },
];

export const REFILL_SEEDS = [
  { plan: Plan.STARTER, links: 500, cents: 449, display: "$4.49" },
  { plan: Plan.PRO, links: 1250, cents: 649, display: "$6.49" },
];

/**
 * Idempotently ensure the pricing catalog exists. Safe to run on every boot.
 * CREATE-ONLY: the `update` branch is deliberately empty so a re-seed never
 * overwrites operator edits made in the DB (the source of truth), never
 * re-activates rows the operator deactivated, and never clobbers
 * `stripePriceId` values written by `pnpm stripe:sync`.
 */
export async function ensurePricingSeed(prisma: PrismaClient): Promise<void> {
  for (const p of PLAN_SEEDS) {
    const { plan, interval, ...rest } = p;
    await prisma.pricingPlan.upsert({
      where: { plan_interval: { plan, interval } },
      update: {},
      create: { plan, interval, active: true, ...rest },
    });
  }
  for (const r of REFILL_SEEDS) {
    const { plan, ...rest } = r;
    await prisma.refillPack.upsert({
      where: { plan },
      update: {},
      create: { plan, active: true, ...rest },
    });
  }
}
