/**
 * Mirror the DB pricing catalog into Stripe and wire up everything an API key
 * can automate. The DATABASE defines the prices; Stripe just reflects them.
 *
 * Idempotent — safe to re-run. Four jobs:
 *   1. Products + Prices for each active plan/refill → write price ids back to DB
 *   2. Webhook endpoint for /webhooks/stripe with exactly the handled events
 *   3. Customer Billing Portal configuration (invoice history, PM update,
 *      cancel at period end, plan switching with proration)
 *   4. Sanity report (price ids, webhook, portal, account charges_enabled)
 *
 * Usage (operator runs with THEIR key; the server never persists it):
 *   STRIPE_SECRET_KEY=sk_test_... pnpm stripe:sync       # test-mode rehearsal
 *   STRIPE_SECRET_KEY=sk_live_... pnpm stripe:sync       # live launch
 *
 * Optional: STRIPE_WEBHOOK_URL (default https://api.lnkify.io/webhooks/stripe).
 * Requires DATABASE_URL (same as the app).
 */
import Stripe from "stripe";
import { PrismaClient, type Plan, type PricingInterval } from "@prisma/client";
// Shared pinned API version — sync-created objects and server-parsed events
// must use the same Stripe API shape.
import { STRIPE_API_VERSION } from "../src/billing/stripe";

const prisma = new PrismaClient();

const secretKey = process.env.STRIPE_SECRET_KEY;
if (!secretKey) {
  console.error("STRIPE_SECRET_KEY is required. Run: STRIPE_SECRET_KEY=sk_... pnpm stripe:sync");
  process.exit(1);
}

const stripe = new Stripe(secretKey, { apiVersion: STRIPE_API_VERSION });

const WEBHOOK_URL = process.env.STRIPE_WEBHOOK_URL || "https://api.lnkify.io/webhooks/stripe";

// Exactly the events billing/webhook.ts processes.
const WEBHOOK_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
];

const intervalToStripe = (i: PricingInterval): "month" | "year" => (i === "ANNUAL" ? "year" : "month");

/** Find-or-create a Stripe Product tagged with our metadata key. Memoized —
 * a plan's monthly and annual prices share one product. */
const productCache = new Map<string, string>();
async function ensureProduct(key: string, name: string): Promise<string> {
  const cached = productCache.get(key);
  if (cached) return cached;
  let id: string;
  const found = await stripe.products.search({ query: `metadata['lnkify_key']:'${key}'`, limit: 1 });
  if (found.data[0]) {
    if (found.data[0].name !== name || !found.data[0].active) {
      await stripe.products.update(found.data[0].id, { name, active: true });
    }
    id = found.data[0].id;
  } else {
    const created = await stripe.products.create({ name, metadata: { lnkify_key: key } });
    id = created.id;
  }
  productCache.set(key, id);
  return id;
}

/**
 * Find-or-create a Price by lookup_key. Stripe prices are immutable, so if the
 * amount/interval changed we create a new price and move the lookup_key to it.
 */
async function ensurePrice(opts: {
  lookupKey: string;
  productId: string;
  amountCents: number;
  recurring?: { interval: "month" | "year" };
}): Promise<string> {
  const existing = await stripe.prices.list({ lookup_keys: [opts.lookupKey], active: true, limit: 1 });
  const match = existing.data[0];
  if (
    match &&
    match.unit_amount === opts.amountCents &&
    ((opts.recurring && match.recurring?.interval === opts.recurring.interval) ||
      (!opts.recurring && !match.recurring))
  ) {
    return match.id;
  }
  const created = await stripe.prices.create({
    currency: "usd",
    unit_amount: opts.amountCents,
    product: opts.productId,
    lookup_key: opts.lookupKey,
    transfer_lookup_key: true,
    ...(opts.recurring ? { recurring: opts.recurring } : {}),
  });
  return created.id;
}

interface SyncedPrice {
  label: string;
  plan: Plan;
  amountCents: number;
  priceId: string;
}

interface SubscriptionPriceRef {
  productId: string;
  priceId: string;
}

async function syncPricesAndProducts(): Promise<{ synced: SyncedPrice[]; subscriptionPrices: SubscriptionPriceRef[] }> {
  const synced: SyncedPrice[] = [];
  const subscriptionPrices: SubscriptionPriceRef[] = [];

  const plans = await prisma.pricingPlan.findMany({ where: { active: true, plan: { not: "FREE" } } });
  for (const p of plans) {
    const productId = await ensureProduct(`plan_${p.plan}`, `lnkify ${p.plan}`);
    const priceId = await ensurePrice({
      lookupKey: `lnkify_${p.plan}_${p.interval}`.toLowerCase(),
      productId,
      amountCents: p.amountCents,
      recurring: { interval: intervalToStripe(p.interval) },
    });
    await prisma.pricingPlan.update({ where: { id: p.id }, data: { stripePriceId: priceId } });
    synced.push({ label: `${p.plan} ${p.interval}`, plan: p.plan, amountCents: p.amountCents, priceId });
    subscriptionPrices.push({ productId, priceId });
  }

  const refills = await prisma.refillPack.findMany({ where: { active: true } });
  for (const r of refills) {
    const productId = await ensureProduct(`refill_${r.plan}`, `lnkify ${r.plan} refill pack`);
    const priceId = await ensurePrice({
      lookupKey: `lnkify_refill_${r.plan}`.toLowerCase(),
      productId,
      amountCents: r.cents,
    });
    await prisma.refillPack.update({ where: { id: r.id }, data: { stripePriceId: priceId } });
    synced.push({ label: `${r.plan} refill`, plan: r.plan, amountCents: r.cents, priceId });
  }

  return { synced, subscriptionPrices };
}

async function ensureWebhook(): Promise<{ status: "created" | "exists"; secret?: string }> {
  const all = await stripe.webhookEndpoints.list({ limit: 100 });
  const existing = all.data.find((w) => w.url === WEBHOOK_URL);
  if (existing) {
    await stripe.webhookEndpoints.update(existing.id, { enabled_events: WEBHOOK_EVENTS });
    return { status: "exists" };
  }
  const created = await stripe.webhookEndpoints.create({ url: WEBHOOK_URL, enabled_events: WEBHOOK_EVENTS });
  return { status: "created", secret: created.secret ?? undefined };
}

async function ensurePortalConfig(subscriptionPrices: SubscriptionPriceRef[]): Promise<string> {
  // Group synced subscription prices by their product for subscription_update
  // (the product ids were captured during the sync — no extra API calls).
  const productToPrices = new Map<string, string[]>();
  for (const { productId, priceId } of subscriptionPrices) {
    const list = productToPrices.get(productId) ?? [];
    list.push(priceId);
    productToPrices.set(productId, list);
  }
  const products = Array.from(productToPrices.entries()).map(([product, prices]) => ({ product, prices }));

  const features: Stripe.BillingPortal.ConfigurationCreateParams.Features = {
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: "at_period_end" },
    ...(products.length > 0
      ? {
          subscription_update: {
            enabled: true,
            default_allowed_updates: ["price"],
            proration_behavior: "create_prorations",
            products,
          },
        }
      : {}),
  };

  const all = await stripe.billingPortal.configurations.list({ limit: 100 });
  const existing = all.data.find((c) => c.metadata?.lnkify_managed === "true");
  if (existing) {
    await stripe.billingPortal.configurations.update(existing.id, { features });
    return existing.id;
  }
  const created = await stripe.billingPortal.configurations.create({
    features,
    metadata: { lnkify_managed: "true" },
  });
  return created.id;
}

async function main(): Promise<void> {
  const mode = secretKey.startsWith("sk_live") ? "LIVE" : "TEST";
  console.log(`\n=== lnkify stripe:sync (${mode} mode) ===\n`);

  const { synced, subscriptionPrices } = await syncPricesAndProducts();
  console.log("Prices synced (DB → Stripe):");
  for (const s of synced) {
    console.log(`  ${s.label.padEnd(18)} $${(s.amountCents / 100).toFixed(2).padStart(7)}  ${s.priceId}`);
  }

  const webhook = await ensureWebhook();
  console.log(`\nWebhook ${WEBHOOK_URL}: ${webhook.status}`);
  if (webhook.secret) {
    console.log("  >>> Paste this into /srv/apps/lnkify/server.env as STRIPE_WEBHOOK_SECRET (shown ONCE):");
    console.log(`      STRIPE_WEBHOOK_SECRET=${webhook.secret}`);
  } else {
    console.log("  (existing endpoint — its STRIPE_WEBHOOK_SECRET must already be in server.env)");
  }

  const portalId = await ensurePortalConfig(subscriptionPrices);
  console.log(`\nCustomer Portal configuration: ${portalId}`);

  const account = await stripe.accounts.retrieve();
  console.log(`\nAccount ${account.id}: charges_enabled=${account.charges_enabled}`);
  if (!account.charges_enabled) {
    console.log("  Account not yet activated for live charges — finish activation in the Stripe dashboard.");
  }

  console.log("\nNext: restart the server (or wait <=5 min for the pricing cache TTL) so it picks up the new price ids.");
  console.log("  sudo systemctl restart lnkify-server\n");
}

main()
  .catch((err) => {
    console.error("stripe:sync failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
