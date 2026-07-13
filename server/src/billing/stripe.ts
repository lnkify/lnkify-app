import Stripe from "stripe";
import { env } from "../utils/env";
import { logger } from "../utils/logger";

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
    apiVersion: "2025-06-01.basil" as Stripe.LatestApiVersion,
  });

  return stripeInstance;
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
