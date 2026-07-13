import Stripe from "stripe";
import { env } from "../utils/env";
import { logger } from "../utils/logger";

// Single pinned Stripe API version for the server AND scripts/stripe-sync.ts —
// objects created by the sync and events parsed by the server must agree. This
// is the Basil GA release: the code reads item-level subscription period fields
// (a Basil change). ("2025-06-01.basil" is NOT a real Stripe version — the API
// rejects it with 400.) The SDK's own types are acacia, so the period-field
// reads are cast; the runtime version here is what actually shapes responses.
export const STRIPE_API_VERSION = "2025-03-31.basil" as Stripe.LatestApiVersion;

let stripeInstance: Stripe | null = null;
let stripeInit = false;
let stripeOverride: Stripe | null | undefined;

/**
 * Test-only seam: inject a fake Stripe client (or null) so billing code paths
 * can be exercised without live keys or network. Pass `undefined` to clear.
 * No effect on production behavior — production never calls this.
 */
export function __setStripeForTest(client: Stripe | null | undefined): void {
  stripeOverride = client;
}

export function getStripe(): Stripe | null {
  if (stripeOverride !== undefined) return stripeOverride;
  if (stripeInit) return stripeInstance;
  stripeInit = true;

  if (!env.STRIPE_SECRET_KEY) {
    logger.warn("STRIPE_SECRET_KEY not set — billing is disabled");
    return null;
  }

  stripeInstance = new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: STRIPE_API_VERSION,
  });

  return stripeInstance;
}

let portalConfigId: string | null | undefined;

/**
 * Resolve the lnkify-managed Billing Portal configuration created by
 * `pnpm stripe:sync`. API-created portal configurations are never the account
 * default (Stripe's `is_default` is read-only, set only by saving Dashboard
 * portal settings), so sessions must reference it explicitly or plan
 * switching/cancellation breaks on accounts with no Dashboard default.
 * Memoized per process; returns null when none exists (falls back to the
 * account default, preserving Dashboard-configured setups).
 */
export async function getLnkifyPortalConfigId(stripe: Stripe): Promise<string | null> {
  if (portalConfigId !== undefined) return portalConfigId;
  try {
    const configs = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
    portalConfigId = configs.data.find((c) => c.metadata?.lnkify_managed === "true")?.id ?? null;
  } catch (err) {
    logger.warn({ err }, "could not list portal configurations — using the account default");
    return null; // do not memoize a transient failure
  }
  return portalConfigId;
}

/** Test-only: reset the memoized portal configuration id. */
export function __resetPortalConfigForTest(): void {
  portalConfigId = undefined;
}

export interface RefillChargeParams {
  stripe: Stripe;
  customerId: string;
  cents: number;
  idempotencyKey: string;
  /**
   * The saved card to charge. Off-session PaymentIntents should name an explicit
   * payment method rather than rely on implicit resolution — Checkout attaches
   * the card to the subscription, so the customer's default may not be set until
   * handleCheckoutCompleted mirrors it into invoice_settings.
   */
  paymentMethodId?: string | undefined;
}

/**
 * Charges a fixed refill pack off-session against the customer's saved card.
 * Returns the confirmed PaymentIntent on success. On SCA (`authentication_required`)
 * or any card error, the underlying Stripe error propagates to the caller, which
 * must NOT credit links in that case (see §7).
 */
export async function chargeRefillPack(
  params: RefillChargeParams,
): Promise<Stripe.PaymentIntent> {
  const { stripe, customerId, cents, idempotencyKey, paymentMethodId } = params;
  return stripe.paymentIntents.create(
    {
      amount: cents,
      currency: "usd",
      customer: customerId,
      off_session: true,
      confirm: true,
      ...(paymentMethodId ? { payment_method: paymentMethodId } : {}),
    },
    { idempotencyKey },
  );
}
