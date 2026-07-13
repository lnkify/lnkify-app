import type { Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import Stripe from "stripe";
import { getStripe } from "./stripe";
import { env } from "../utils/env";
import { logger } from "../utils/logger";
// Map a Stripe price id to a plan from the DB pricing catalog (PricingPlan.
// stripePriceId → plan). Returns null for an unrecognized price so callers can
// ignore the event instead of silently defaulting a Pro subscriber down to
// Starter. FREE has no stripePriceId, so a real subscription price never maps
// to FREE — paid-only semantics preserved.
import { planForPriceId } from "./pricingCache";

export async function handleStripeWebhook(
  req: Request,
  res: Response,
  prisma: PrismaClient,
): Promise<void> {
  const stripe = getStripe();
  if (!stripe) {
    res.status(500).json({ error: "Stripe not configured" });
    return;
  }

  const sig = req.get("stripe-signature");
  if (!sig) {
    res.status(400).json({ error: "Missing stripe-signature header" });
    return;
  }

  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    res.status(500).json({ error: "Webhook secret not configured" });
    return;
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body as Buffer,
      sig,
      secret,
    );
  } catch (err) {
    logger.error({ err }, "stripe webhook signature verification failed");
    res.status(400).json({ error: "Webhook signature verification failed" });
    return;
  }

  // Dedupe: if we already recorded this event, it was processed exactly once — ack and skip.
  const alreadyProcessed = await prisma.processedWebhookEvent.findUnique({
    where: { id: event.id },
  });
  if (alreadyProcessed) {
    res.status(200).json({ received: true });
    return;
  }

  // Process FIRST. Only record the ledger row AFTER processing succeeds, so a transient
  // handler failure never marks the event processed — Stripe will redeliver and we retry.
  // The handlers are idempotent upserts, so reprocessing a redelivery is safe.
  try {
    await processStripeEvent(prisma, event);
  } catch (err) {
    logger.error(
      { err, eventId: event.id, type: event.type },
      "stripe webhook processing error",
    );
    // Do NOT record the ledger row. Return a retryable status so Stripe redelivers.
    res.status(500).json({ error: "Webhook processing failed" });
    return;
  }

  // Record the ledger row only after success. A concurrent redelivery may have raced us
  // to processing; treat a unique-constraint conflict as already-recorded (still exactly once).
  try {
    await prisma.processedWebhookEvent.create({
      data: { id: event.id, type: event.type },
    });
  } catch (err: unknown) {
    if (!isUniqueConstraintError(err)) {
      logger.error(
        { err, eventId: event.id, type: event.type },
        "stripe webhook ledger insert failed",
      );
      res.status(500).json({ error: "Webhook ledger insert failed" });
      return;
    }
  }

  res.status(200).json({ received: true });
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

/**
 * Extracts the subscription id from a Stripe Invoice under the pinned Basil
 * (`2025-06-01.basil`) API version. The id may arrive on the top-level `subscription`
 * field (string or expandable Subscription) or, when that is absent, on the first line
 * item. Narrows the `string | Stripe.Subscription | null` union without casts.
 */
function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const top = subscriptionRefToId(invoice.subscription);
  if (top) return top;

  for (const line of invoice.lines.data) {
    const fromLine = subscriptionRefToId(line.subscription);
    if (fromLine) return fromLine;
  }
  return null;
}

function subscriptionRefToId(
  ref: string | Stripe.Subscription | null | undefined,
): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

async function processStripeEvent(prisma: PrismaClient, event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      await handleCheckoutCompleted(prisma, session, event);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subscription = event.data.object;
      await handleSubscriptionUpdate(prisma, subscription, event);
      break;
    }
    case "invoice.paid": {
      const invoice = event.data.object;
      await handleInvoicePaid(prisma, invoice);
      break;
    }
    case "invoice.payment_failed": {
      const invoice = event.data.object;
      await handleInvoiceFailed(prisma, invoice);
      break;
    }
  }
}

type SubStatus =
  | "ACTIVE"
  | "TRIALING"
  | "PAST_DUE"
  | "CANCELED"
  | "INCOMPLETE"
  | "INCOMPLETE_EXPIRED"
  | "UNPAID"
  | "PAUSED";

const STATUS_MAP: Record<string, SubStatus> = {
  active: "ACTIVE",
  past_due: "PAST_DUE",
  canceled: "CANCELED",
  incomplete: "INCOMPLETE",
  incomplete_expired: "INCOMPLETE_EXPIRED",
  unpaid: "UNPAID",
  paused: "PAUSED",
  trialing: "TRIALING",
};

function mapStatus(stripeStatus: string): SubStatus {
  const mapped = STATUS_MAP[stripeStatus];
  if (mapped) return mapped;
  // Fail toward the non-entitling direction: an unrecognized status (e.g. a new
  // Stripe state we don't map yet) must never be treated as ACTIVE and grant
  // paid features. INCOMPLETE keeps the row inert until a known status arrives.
  logger.warn({ stripeStatus }, "unmapped Stripe subscription status; defaulting to INCOMPLETE");
  return "INCOMPLETE";
}

async function handleCheckoutCompleted(
  prisma: PrismaClient,
  session: Stripe.Checkout.Session,
  event: Stripe.Event,
): Promise<void> {
  const userId = session.client_reference_id || session.metadata?.userId;
  if (!userId) return;

  const customerId = session.customer as string;
  const subscriptionId = session.subscription as string;

  if (!subscriptionId) return;

  const stripe = getStripe();
  if (!stripe) return;

  const stripeSub = await stripe.subscriptions.retrieve(subscriptionId);
  const item = stripeSub.items.data[0];
  const periodItem = item as unknown as { current_period_start?: number; current_period_end?: number } | undefined;
  const priceId = item?.price?.id ?? null;

  const plan = planForPriceId(priceId);
  if (!plan) {
    logger.error({ userId, priceId, subscriptionId, eventId: event.id }, "checkout completed with an unconfigured Stripe price id; ignoring (check pricing catalog / stripe:sync)");
    return;
  }

  // Checkout attaches the collected card to the SUBSCRIPTION, not to the
  // customer's invoice_settings. Mirror it onto the customer so later
  // off-session charges (auto-refill) have a default payment method to use.
  // Non-fatal: a failure here must not block subscription activation.
  const defaultPm =
    typeof stripeSub.default_payment_method === "string"
      ? stripeSub.default_payment_method
      : stripeSub.default_payment_method?.id ?? null;
  if (defaultPm) {
    try {
      await stripe.customers.update(customerId, {
        invoice_settings: { default_payment_method: defaultPm },
      });
    } catch (err) {
      logger.warn({ err, userId, customerId }, "failed to mirror subscription payment method to customer invoice_settings");
    }
  }

  // Honor the actual subscription status (D4: a 7-day trial yields TRIALING, not ACTIVE).
  const status = mapStatus(stripeSub.status);

  const billingDay = new Date((periodItem?.current_period_start ?? 0) * 1000).getUTCDate();
  const anchorDay = Math.min(billingDay || 1, 28);

  await prisma.subscription.upsert({
    where: { userId },
    update: {
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      stripePriceId: priceId,
      plan,
      status,
      cancelAtPeriodEnd: false,
      currentPeriodStart: periodItem?.current_period_start ? new Date(periodItem.current_period_start * 1000) : null,
      currentPeriodEnd: periodItem?.current_period_end ? new Date(periodItem.current_period_end * 1000) : null,
      anchorDay,
      hasTrialed: true,
      lastEventAt: new Date(event.created * 1000),
    },
    create: {
      userId,
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      stripePriceId: priceId,
      plan,
      status,
      cancelAtPeriodEnd: false,
      currentPeriodStart: periodItem?.current_period_start ? new Date(periodItem.current_period_start * 1000) : null,
      currentPeriodEnd: periodItem?.current_period_end ? new Date(periodItem.current_period_end * 1000) : null,
      anchorDay,
      hasTrialed: true,
      lastEventAt: new Date(event.created * 1000),
    },
  });

  logger.info({ userId, plan, subscriptionId }, "subscription activated via checkout");
}

export async function handleSubscriptionUpdate(
  prisma: PrismaClient,
  stripeSub: Stripe.Subscription,
  event: Stripe.Event,
): Promise<void> {
  let userId = stripeSub.metadata?.userId;
  if (!userId) {
    const sub = await prisma.subscription.findUnique({
      where: { stripeSubscriptionId: stripeSub.id },
    });
    if (sub) {
      userId = sub.userId;
    } else {
      logger.warn({ subscriptionId: stripeSub.id, eventId: event.id }, "missing metadata.userId on subscription event");
      return;
    }
  }

  const existing = await prisma.subscription.findUnique({ where: { userId } });
  if (existing?.lastEventAt) {
    const eventTime = new Date(event.created * 1000);
    if (eventTime <= existing.lastEventAt) {
      logger.info({ eventId: event.id, type: event.type }, "skipping stale subscription event");
      return;
    }
  }

  const item = stripeSub.items.data[0];
  const periodItem = item as unknown as { current_period_start?: number; current_period_end?: number } | undefined;
  const priceId = item?.price?.id ?? null;

  const status = mapStatus(stripeSub.status);
  const cancelAtPeriodEnd = stripeSub.cancel_at_period_end === true;

  const isDeletion = event.type === "customer.subscription.deleted";
  if (isDeletion && !existing) {
    logger.warn({ subscriptionId: stripeSub.id, userId, eventId: event.id }, "deletion event for unknown local subscription; ignoring");
    return;
  }
  const resolvedPlan = planForPriceId(priceId);
  if (!resolvedPlan && !isDeletion) {
    // Unknown price id. For a KNOWN local subscription this is expected after a
    // price change: stripe:sync replaces the catalog's stripePriceId (Stripe
    // prices are immutable) while existing subscribers keep billing on the old
    // one. Their lifecycle still must sync — keep the existing plan label (no
    // silent up/downgrade) and fall through to update status/periods/cancel.
    // With NO local row we cannot infer a plan from an unknown price: ignore.
    if (!existing || existing.stripeSubscriptionId !== stripeSub.id) {
      logger.error({ userId, priceId, subscriptionId: stripeSub.id, eventId: event.id }, "subscription update with an unconfigured Stripe price id and no matching local subscription; ignoring (check pricing catalog / stripe:sync)");
      return;
    }
    logger.warn({ userId, priceId, subscriptionId: stripeSub.id, eventId: event.id }, "subscription update with a legacy Stripe price id — syncing status/periods, keeping the existing plan");
  }
  // On deletion (or a legacy price id) the plan label is kept rather than
  // fabricated from an unknown price.
  const plan: string = resolvedPlan ?? existing?.plan ?? "STARTER";

  // Keep the customer's off-session card fresh: a plan switch or card update
  // via the portal can change the subscription's default payment method. Same
  // non-fatal mirror as handleCheckoutCompleted (auto-refill depends on it).
  const subPm =
    typeof stripeSub.default_payment_method === "string"
      ? stripeSub.default_payment_method
      : stripeSub.default_payment_method?.id ?? null;
  if (subPm && stripeSub.customer) {
    const stripe = getStripe();
    if (stripe) {
      try {
        await stripe.customers.update(stripeSub.customer as string, {
          invoice_settings: { default_payment_method: subPm },
        });
      } catch (err) {
        logger.warn({ err, userId }, "failed to mirror subscription payment method to customer invoice_settings");
      }
    }
  }

  const effectiveStatus: SubStatus = isDeletion ? "CANCELED" : status;

  const billingDay = new Date((periodItem?.current_period_start ?? 0) * 1000).getUTCDate();
  const anchorDay = Math.min(billingDay || 1, 28);

  await prisma.subscription.upsert({
    where: { userId },
    update: {
      stripeCustomerId: stripeSub.customer as string,
      stripeSubscriptionId: stripeSub.id,
      stripePriceId: priceId,
      plan: plan as "FREE" | "STARTER" | "PRO",
      status: effectiveStatus,
      cancelAtPeriodEnd,
      currentPeriodStart: periodItem?.current_period_start ? new Date(periodItem.current_period_start * 1000) : null,
      currentPeriodEnd: periodItem?.current_period_end ? new Date(periodItem.current_period_end * 1000) : null,
      lastEventAt: new Date(event.created * 1000),
    },
    create: {
      userId,
      stripeCustomerId: stripeSub.customer as string,
      stripeSubscriptionId: stripeSub.id,
      stripePriceId: priceId,
      plan: plan as "FREE" | "STARTER" | "PRO",
      status: effectiveStatus,
      cancelAtPeriodEnd,
      currentPeriodStart: periodItem?.current_period_start ? new Date(periodItem.current_period_start * 1000) : null,
      currentPeriodEnd: periodItem?.current_period_end ? new Date(periodItem.current_period_end * 1000) : null,
      anchorDay,
      lastEventAt: new Date(event.created * 1000),
    },
  });
}

async function handleInvoicePaid(prisma: PrismaClient, invoice: Stripe.Invoice): Promise<void> {
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return;

  await prisma.subscription.updateMany({
    where: { stripeSubscriptionId: subscriptionId, status: "PAST_DUE" },
    data: { status: "ACTIVE", hasPaid: true },
  });

  await prisma.subscription.updateMany({
    where: { stripeSubscriptionId: subscriptionId, hasPaid: false },
    data: { hasPaid: true },
  });
}

async function handleInvoiceFailed(prisma: PrismaClient, invoice: Stripe.Invoice): Promise<void> {
  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) return;

  await prisma.subscription.updateMany({
    where: {
      stripeSubscriptionId: subscriptionId,
      status: { notIn: ["CANCELED", "INCOMPLETE_EXPIRED"] },
    },
    data: { status: "PAST_DUE" },
  });
}
