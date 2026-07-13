/* eslint-disable @typescript-eslint/require-await -- async test-double methods return Promises without awaiting */
// Configure env before any module reads it (env getters are lazy; getStripe caches).
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
process.env.APP_URL = process.env.APP_URL ?? "https://app.lnkify.io";

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import type { Plan } from "@prisma/client";
import checkoutResolvers from "../../api/Subscription/createCheckoutSession/createCheckoutSession";
import { handleStripeWebhook } from "../webhook";
import { chargeRefillPack, __setStripeForTest } from "../stripe";
import { __setPricingSnapshotForTest } from "../pricingCache";

const createCheckoutSession = (
  checkoutResolvers.Mutation as { createCheckoutSession: (p: unknown, a: unknown, c: unknown) => Promise<unknown> }
).createCheckoutSession;

beforeEach(() => {
  __setPricingSnapshotForTest({
    byPriceId: new Map<string, Plan>([["price_sm", "STARTER"]]),
    allowedPriceIds: new Set(["price_sm"]),
  });
});
afterEach(() => __setStripeForTest(undefined));

// ---- §10.1: refuse checkout for an already-subscribed user --------------------
void describe("createCheckoutSession — double-subscribe guard (§10.1)", () => {
  void it("throws use-the-portal for an ACTIVE subscriber with a Stripe subscription", async () => {
    __setStripeForTest({
      checkout: { sessions: { create: async () => ({ url: "https://should-not-reach" }) } },
    } as unknown as Parameters<typeof __setStripeForTest>[0]);

    const ctx = {
      getUserId: () => "u1",
      prisma: {
        subscription: {
          findUnique: async () => ({ stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", status: "ACTIVE", hasPaid: true, hasTrialed: true }),
        },
      },
    };

    await assert.rejects(
      () => createCheckoutSession(undefined, { priceId: "price_sm" }, ctx),
      /billing portal/i,
    );
  });

  void it("proceeds for a FREE user without a Stripe subscription", async () => {
    let created = false;
    __setStripeForTest({
      checkout: { sessions: { create: async () => { created = true; return { url: "https://checkout.stripe/x" }; } } },
    } as unknown as Parameters<typeof __setStripeForTest>[0]);

    const ctx = {
      getUserId: () => "u1",
      prisma: {
        subscription: {
          findUnique: async () => ({ stripeCustomerId: "cus_1", stripeSubscriptionId: null, status: "ACTIVE", hasPaid: false, hasTrialed: false }),
        },
      },
    };

    const res = (await createCheckoutSession(undefined, { priceId: "price_sm" }, ctx)) as { url: string };
    assert.equal(created, true);
    assert.ok(res.url.startsWith("https://checkout.stripe"));
  });
});

// ---- §10.3: do not burn the trial before redirect ----------------------------
void describe("createCheckoutSession — trial not burned on redirect (§10.3)", () => {
  void it("sets trial_period_days but never writes hasTrialed", async () => {
    const cap: { params: { subscription_data?: { trial_period_days?: number } } | null } = { params: null };
    let subscriptionUpdated = false;
    __setStripeForTest({
      checkout: { sessions: { create: async (p: unknown) => { cap.params = p as { subscription_data?: { trial_period_days?: number } }; return { url: "https://checkout.stripe/x" }; } } },
    } as unknown as Parameters<typeof __setStripeForTest>[0]);

    const ctx = {
      getUserId: () => "u1",
      prisma: {
        subscription: {
          findUnique: async () => ({ stripeCustomerId: "cus_1", stripeSubscriptionId: null, status: "ACTIVE", hasPaid: false, hasTrialed: false }),
          update: async () => { subscriptionUpdated = true; return {}; },
        },
      },
    };

    await createCheckoutSession(undefined, { priceId: "price_sm" }, ctx);
    assert.ok(cap.params, "checkout session was created");
    assert.equal(cap.params.subscription_data?.trial_period_days, 7, "trial offered in the session");
    assert.equal(subscriptionUpdated, false, "hasTrialed NOT written before checkout completes");
  });
});

// ---- §10.2a: chargeRefillPack passes an explicit payment method --------------
void describe("chargeRefillPack — explicit payment method (§10.2)", () => {
  void it("forwards paymentMethodId to the PaymentIntent", async () => {
    const cap: { params: { payment_method?: string } | null } = { params: null };
    const fakeStripe = {
      paymentIntents: { create: async (params: unknown) => { cap.params = params as { payment_method?: string }; return { id: "pi_1" }; } },
    };
    await chargeRefillPack({
      stripe: fakeStripe as unknown as Parameters<typeof chargeRefillPack>[0]["stripe"],
      customerId: "cus_1",
      cents: 449,
      idempotencyKey: "refill:sub_1:2026-07-13:0",
      paymentMethodId: "pm_123",
    });
    assert.ok(cap.params);
    assert.equal(cap.params.payment_method, "pm_123");
  });
});

// ---- §10.2b: checkout completion mirrors the card to invoice_settings --------
void describe("handleCheckoutCompleted — mirrors payment method to customer (§10.2)", () => {
  beforeEach(() => {
    __setPricingSnapshotForTest({
      byPriceId: new Map<string, Plan>([["price_sm", "STARTER"]]),
      allowedPriceIds: new Set(["price_sm"]),
    });
  });

  void it("calls customers.update with invoice_settings.default_payment_method", async () => {
    const cap: { update: { id: string; params: { invoice_settings?: { default_payment_method?: string } } } | null } = { update: null };
    const NOW = Math.floor(Date.now() / 1000);

    const event = {
      id: "evt_checkout_1",
      type: "checkout.session.completed",
      created: NOW,
      data: { object: { client_reference_id: "u1", customer: "cus_1", subscription: "sub_1" } },
    };

    __setStripeForTest({
      webhooks: { constructEvent: () => event },
      subscriptions: {
        retrieve: async () => ({
          id: "sub_1",
          status: "active",
          default_payment_method: "pm_card_1",
          items: { data: [{ price: { id: "price_sm" }, current_period_start: NOW - 86400, current_period_end: NOW + 86400 * 30 }] },
        }),
      },
      customers: { update: async (id: string, params: unknown) => { cap.update = { id, params: params as { invoice_settings?: { default_payment_method?: string } } }; return {}; } },
    } as unknown as Parameters<typeof __setStripeForTest>[0]);

    const prisma = {
      processedWebhookEvent: { findUnique: async () => null, create: async () => ({}) },
      subscription: { upsert: async () => ({}) },
    };

    const headers: Record<string, string> = { "stripe-signature": "sig" };
    const req = { body: Buffer.from("{}"), headers, get: (h: string) => headers[h.toLowerCase()] };
    let statusCode = 0;
    const res = {
      status(code: number) { statusCode = code; return this; },
      json() { return this; },
      send() { return this; },
    };

    await handleStripeWebhook(
      req as unknown as Parameters<typeof handleStripeWebhook>[0],
      res as unknown as Parameters<typeof handleStripeWebhook>[1],
      prisma as unknown as Parameters<typeof handleStripeWebhook>[2],
    );

    assert.equal(statusCode, 200, "webhook acknowledged");
    assert.ok(cap.update, "customers.update was called");
    assert.equal(cap.update.id, "cus_1");
    assert.equal(cap.update.params.invoice_settings?.default_payment_method, "pm_card_1");
  });
});
