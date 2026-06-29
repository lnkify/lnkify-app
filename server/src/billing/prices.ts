import { Plan } from "@prisma/client";

export interface BillingPlanPrice {
  plan: Plan;
  interval: "monthly" | "annual" | "once";
  priceId: string | undefined;
  displayPrice: string;
  displayPerMonth: string;
  yearlyTotal?: string;
  links: number;
  description: string;
  features: string[];
}

export const STARTER_LINKS = 1000;
export const PRO_LINKS = 7500;

export const BILLING_PLANS: BillingPlanPrice[] = [
  {
    plan: "FREE",
    interval: "monthly",
    priceId: undefined,
    displayPrice: "$0",
    displayPerMonth: "$0/mo",
    links: 25,
    description: "Get started with basic link shortening",
    features: ["25 links/month", "Basic analytics (90 days)", "QR codes"],
  },
  {
    plan: "STARTER",
    interval: "monthly",
    priceId: process.env.STRIPE_PRICE_STARTER_MONTHLY || undefined,
    displayPrice: "$8.99",
    displayPerMonth: "$8.99/mo",
    yearlyTotal: "$89.99/yr",
    links: 1000,
    description: "For growing creators and small teams",
    features: [
      "1,000 links/month",
      "API access",
      "MCP / AI-native tools",
      "1 custom domain",
      "12-month analytics",
      "Bulk operations (100)",
      "QR codes",
    ],
  },
  {
    plan: "STARTER",
    interval: "annual",
    priceId: process.env.STRIPE_PRICE_STARTER_ANNUAL || undefined,
    displayPrice: "$89.99",
    displayPerMonth: "$7.50/mo",
    yearlyTotal: "$89.99/yr",
    links: 1000,
    description: "For growing creators and small teams",
    features: [
      "1,000 links/month",
      "API access",
      "MCP / AI-native tools",
      "1 custom domain",
      "12-month analytics",
      "Bulk operations (100)",
      "QR codes",
      "2 months free",
    ],
  },
  {
    plan: "PRO",
    interval: "monthly",
    priceId: process.env.STRIPE_PRICE_PRO_MONTHLY || undefined,
    displayPrice: "$38.99",
    displayPerMonth: "$38.99/mo",
    yearlyTotal: "$389.99/yr",
    links: 7500,
    description: "For power users and businesses",
    features: [
      "7,500 links/month",
      "API access",
      "MCP / AI-native tools",
      "5 custom domains",
      "24-month analytics",
      "Bulk operations (500)",
      "QR codes",
    ],
  },
  {
    plan: "PRO",
    interval: "annual",
    priceId: process.env.STRIPE_PRICE_PRO_ANNUAL || undefined,
    displayPrice: "$389.99",
    displayPerMonth: "$32.50/mo",
    yearlyTotal: "$389.99/yr",
    links: 7500,
    description: "For power users and businesses",
    features: [
      "7,500 links/month",
      "API access",
      "MCP / AI-native tools",
      "5 custom domains",
      "24-month analytics",
      "Bulk operations (500)",
      "QR codes",
      "2 months free",
    ],
  },
];

export const REFILL_PACKS: Record<Plan, { links: number; cents: number; display: string }> = {
  FREE: { links: 0, cents: 0, display: "$0" },
  STARTER: { links: 500, cents: 449, display: "$4.49" },
  PRO: { links: 1250, cents: 649, display: "$6.49" },
};
