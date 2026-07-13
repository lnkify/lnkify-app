// Configure Stripe before any module reads it (env getters are lazy; getStripe caches).
const WEBHOOK_SECRET = "whsec_test_secret";
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;

import { describe, it, beforeEach } from "node:test";
import assert from "node:assert";
import Stripe from "stripe";
import type { Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { handleSubscriptionUpdate, handleStripeWebhook } from "../webhook";
import { getStripe } from "../stripe";
import { __setPricingSnapshotForTest } from "../pricingCache";
import type { Plan } from "@prisma/client";

// planForPriceId now resolves via the DB pricing cache (not env). Seed the
// snapshot with the price ids these tests exercise; unmapped ids stay null.
__setPricingSnapshotForTest({
  byPriceId: new Map<string, Plan>([
    ["price_pro_mo", "PRO"],
    ["price_pro_yr", "PRO"],
    ["price_starter_mo", "STARTER"],
    ["price_starter_yr", "STARTER"],
    ["price_starter_trial", "STARTER"],
  ]),
  allowedPriceIds: new Set(["price_pro_mo", "price_pro_yr", "price_starter_mo", "price_starter_yr", "price_starter_trial"]),
});

interface UpsertLog {
  args: Record<string, unknown> | null;
}

function makePrisma(findUniqueResult: unknown, upsertLog: UpsertLog) {
  return {
    subscription: {
      findUnique: () => Promise.resolve(findUniqueResult),
      upsert: (args: Record<string, unknown>) => {
        upsertLog.args = args;
        return Promise.resolve({});
      },
    },
  };
}

const NOW_SEC = Math.floor(Date.now() / 1000);

function getPlan(args: Record<string, unknown>): unknown {
  const create = args.create as Record<string, unknown> | undefined;
  return create?.plan;
}

void describe("handleSubscriptionUpdate", () => {
  beforeEach(() => {
    delete process.env.STRIPE_PRICE_PRO_MONTHLY;
    delete process.env.STRIPE_PRICE_PRO_ANNUAL;
    delete process.env.STRIPE_PRICE_STARTER_MONTHLY;
    delete process.env.STRIPE_PRICE_STARTER_ANNUAL;
  });

  void it("maps priceId PRO_MONTHLY to plan PRO", async () => {
    process.env.STRIPE_PRICE_PRO_MONTHLY = "price_pro_mo";
    process.env.STRIPE_PRICE_PRO_ANNUAL = "price_pro_yr";

    const log: UpsertLog = { args: null };
    const prisma = makePrisma(null, log);

    const stripeSub = {
      id: "sub_1",
      metadata: { userId: "user_1" },
      status: "active",
      cancel_at_period_end: false,
      customer: "cus_1",
      items: {
        data: [{
          price: { id: "price_pro_mo" },
          current_period_start: NOW_SEC - 86400,
          current_period_end: NOW_SEC + 86400 * 30,
        }],
      },
    };

    const event = {
      id: "evt_1",
      type: "customer.subscription.updated",
      created: NOW_SEC,
    };

    await handleSubscriptionUpdate(
      prisma as unknown as Parameters<typeof handleSubscriptionUpdate>[0],
      stripeSub as unknown as Parameters<typeof handleSubscriptionUpdate>[1],
      event as unknown as Parameters<typeof handleSubscriptionUpdate>[2],
    );

    assert.ok(log.args, "upsert should have been called");
    assert.equal(getPlan(log.args), "PRO");
  });

  void it("maps priceId STARTER_ANNUAL to plan STARTER", async () => {
    process.env.STRIPE_PRICE_STARTER_ANNUAL = "price_starter_yr";
    process.env.STRIPE_PRICE_STARTER_MONTHLY = "price_starter_mo";

    const log: UpsertLog = { args: null };
    const prisma = makePrisma(null, log);

    const stripeSub = {
      id: "sub_2",
      metadata: { userId: "user_2" },
      status: "active",
      cancel_at_period_end: false,
      customer: "cus_2",
      items: {
        data: [{
          price: { id: "price_starter_yr" },
          current_period_start: NOW_SEC - 86400,
          current_period_end: NOW_SEC + 86400 * 30,
        }],
      },
    };

    const event = {
      id: "evt_2",
      type: "customer.subscription.updated",
      created: NOW_SEC,
    };

    await handleSubscriptionUpdate(
      prisma as unknown as Parameters<typeof handleSubscriptionUpdate>[0],
      stripeSub as unknown as Parameters<typeof handleSubscriptionUpdate>[1],
      event as unknown as Parameters<typeof handleSubscriptionUpdate>[2],
    );

    assert.ok(log.args, "upsert should have been called");
    assert.equal(getPlan(log.args), "STARTER");
  });

  void it("ignores an update whose priceId is not a configured plan (no silent downgrade)", async () => {
    const log: UpsertLog = { args: null };
    const prisma = makePrisma(null, log);

    const stripeSub = {
      id: "sub_3",
      metadata: { userId: "user_3" },
      status: "active",
      cancel_at_period_end: false,
      customer: "cus_3",
      items: {
        data: [{
          price: { id: "some_unknown_price" },
          current_period_start: NOW_SEC - 86400,
          current_period_end: NOW_SEC + 86400 * 30,
        }],
      },
    };

    const event = {
      id: "evt_3",
      type: "customer.subscription.updated",
      created: NOW_SEC,
    };

    await handleSubscriptionUpdate(
      prisma as unknown as Parameters<typeof handleSubscriptionUpdate>[0],
      stripeSub as unknown as Parameters<typeof handleSubscriptionUpdate>[1],
      event as unknown as Parameters<typeof handleSubscriptionUpdate>[2],
    );

    // An unrecognized price must NOT default a (possibly Pro) subscriber to
    // Starter — the event is ignored entirely.
    assert.equal(log.args, null);
  });

  void it("stale event before existing lastEventAt is skipped", async () => {
    const laterTime = new Date("2025-06-01T00:00:00Z");
    const earlierEpoch = Math.floor(new Date("2025-05-01T00:00:00Z").getTime() / 1000);

    const log: UpsertLog = { args: null };
    const existingSub = { userId: "user_4", lastEventAt: laterTime };
    const prisma = makePrisma(existingSub, log);

    const stripeSub = {
      id: "sub_4",
      metadata: { userId: "user_4" },
      status: "active",
      cancel_at_period_end: false,
      customer: "cus_4",
      items: {
        data: [{
          price: { id: "price_starter_mo" },
          current_period_start: earlierEpoch - 86400,
          current_period_end: earlierEpoch + 86400 * 30,
        }],
      },
    };

    const event = {
      id: "evt_stale",
      type: "customer.subscription.updated",
      created: earlierEpoch,
    };

    await handleSubscriptionUpdate(
      prisma as unknown as Parameters<typeof handleSubscriptionUpdate>[0],
      stripeSub as unknown as Parameters<typeof handleSubscriptionUpdate>[1],
      event as unknown as Parameters<typeof handleSubscriptionUpdate>[2],
    );

    assert.equal(log.args, null, "upsert should NOT be called for stale event");
  });

  void it("newer event after existing lastEventAt proceeds", async () => {
    const earlierTime = new Date("2025-05-01T00:00:00Z");
    const laterEpoch = Math.floor(new Date("2025-06-01T00:00:00Z").getTime() / 1000);

    process.env.STRIPE_PRICE_STARTER_MONTHLY = "price_starter_mo";

    const log: UpsertLog = { args: null };
    const existingSub = { userId: "user_5", lastEventAt: earlierTime };
    const prisma = makePrisma(existingSub, log);

    const stripeSub = {
      id: "sub_5",
      metadata: { userId: "user_5" },
      status: "active",
      cancel_at_period_end: false,
      customer: "cus_5",
      items: {
        data: [{
          price: { id: "price_starter_mo" },
          current_period_start: laterEpoch - 86400,
          current_period_end: laterEpoch + 86400 * 30,
        }],
      },
    };

    const event = {
      id: "evt_newer",
      type: "customer.subscription.updated",
      created: laterEpoch,
    };

    await handleSubscriptionUpdate(
      prisma as unknown as Parameters<typeof handleSubscriptionUpdate>[0],
      stripeSub as unknown as Parameters<typeof handleSubscriptionUpdate>[1],
      event as unknown as Parameters<typeof handleSubscriptionUpdate>[2],
    );

    assert.ok(log.args, "upsert should be called for newer event");
  });

  void it("skips when metadata.userId is missing", async () => {
    const log: UpsertLog = { args: null };
    const prisma = makePrisma(null, log);

    const stripeSub = {
      id: "sub_6",
      metadata: {},
      status: "active",
      cancel_at_period_end: false,
      customer: "cus_6",
      items: { data: [] },
    };

    const event = {
      id: "evt_no_user",
      type: "customer.subscription.updated",
      created: NOW_SEC,
    };

    await handleSubscriptionUpdate(
      prisma as unknown as Parameters<typeof handleSubscriptionUpdate>[0],
      stripeSub as unknown as Parameters<typeof handleSubscriptionUpdate>[1],
      event as unknown as Parameters<typeof handleSubscriptionUpdate>[2],
    );

    assert.equal(log.args, null, "upsert should NOT be called when userId is missing");
  });
});

// ---------------------------------------------------------------------------
// handleStripeWebhook — exactly-once ordering, dedupe, retry, invoice handlers
// ---------------------------------------------------------------------------

interface MockRes {
  statusCode: number | null;
  body: unknown;
  status(code: number): MockRes;
  json(payload: unknown): MockRes;
}

function makeRes(): MockRes {
  const res: MockRes = {
    statusCode: null,
    body: null,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
  };
  return res;
}

function signedRequest(event: unknown): Request {
  const payload = JSON.stringify(event);
  const stripe = getStripe();
  assert.ok(stripe, "stripe must be configured for webhook tests");
  const header = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: WEBHOOK_SECRET,
  });
  const req = {
    body: Buffer.from(payload, "utf8"),
    get(name: string): string | undefined {
      return name.toLowerCase() === "stripe-signature" ? header : undefined;
    },
  };
  return req as unknown as Request;
}

interface LedgerState {
  recorded: Set<string>;
  createCalls: number;
}

interface UpdateManyLog {
  calls: Array<Record<string, unknown>>;
}

function makeWebhookPrisma(opts: {
  ledger: LedgerState;
  updateManyLog?: UpdateManyLog;
  updateManyThrows?: boolean;
}): PrismaClient {
  const { ledger, updateManyLog, updateManyThrows } = opts;
  const prisma = {
    processedWebhookEvent: {
      findUnique: (args: { where: { id: string } }) =>
        Promise.resolve(ledger.recorded.has(args.where.id) ? { id: args.where.id } : null),
      create: (args: { data: { id: string; type: string } }) => {
        ledger.createCalls += 1;
        if (ledger.recorded.has(args.data.id)) {
          return Promise.reject(Object.assign(new Error("dup"), { code: "P2002" }));
        }
        ledger.recorded.add(args.data.id);
        return Promise.resolve(args.data);
      },
    },
    subscription: {
      updateMany: (args: Record<string, unknown>) => {
        if (updateManyThrows) {
          return Promise.reject(new Error("transient db failure"));
        }
        updateManyLog?.calls.push(args);
        return Promise.resolve({ count: 1 });
      },
    },
  };
  return prisma as unknown as PrismaClient;
}

const SUB_ID = "sub_invoice_1";

function invoicePaidEvent(id: string, subscriptionId: string): Record<string, unknown> {
  return {
    id,
    type: "invoice.paid",
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        id: "in_1",
        object: "invoice",
        subscription: subscriptionId,
        lines: { data: [] },
      },
    },
  };
}

void describe("handleStripeWebhook — exactly-once / retry semantics", () => {
  void it("invalid signature returns 400 and does not record ledger", async () => {
    const ledger: LedgerState = { recorded: new Set(), createCalls: 0 };
    const prisma = makeWebhookPrisma({ ledger });
    const req = {
      body: Buffer.from("{}", "utf8"),
      get: () => "t=1,v1=bogus",
    } as unknown as Request;
    const res = makeRes();

    await handleStripeWebhook(req, res as unknown as Response, prisma);

    assert.equal(res.statusCode, 400);
    assert.equal(ledger.createCalls, 0, "ledger must not be written on bad signature");
  });

  void it("handler that throws does NOT record the ledger and returns retryable 500", async () => {
    const ledger: LedgerState = { recorded: new Set(), createCalls: 0 };
    const prisma = makeWebhookPrisma({ ledger, updateManyThrows: true });
    const req = signedRequest(invoicePaidEvent("evt_throw", SUB_ID));
    const res = makeRes();

    await handleStripeWebhook(req, res as unknown as Response, prisma);

    assert.equal(res.statusCode, 500, "processing error must surface a retryable status");
    assert.equal(ledger.createCalls, 0, "ledger must NOT be written when processing fails");
    assert.equal(ledger.recorded.size, 0);
  });

  void it("invoice.paid clears PAST_DUE reading the correct subscription id", async () => {
    const ledger: LedgerState = { recorded: new Set(), createCalls: 0 };
    const updateManyLog: UpdateManyLog = { calls: [] };
    const prisma = makeWebhookPrisma({ ledger, updateManyLog });
    const req = signedRequest(invoicePaidEvent("evt_paid", SUB_ID));
    const res = makeRes();

    await handleStripeWebhook(req, res as unknown as Response, prisma);

    assert.equal(res.statusCode, 200);
    assert.equal(updateManyLog.calls.length, 2, "updateMany should run twice (PAST_DUE recovery + hasPaid mark)");
    const call = updateManyLog.calls[0];
    assert.ok(call);
    const where = call.where as Record<string, unknown>;
    assert.equal(where.stripeSubscriptionId, SUB_ID);
    assert.equal(where.status, "PAST_DUE");
    const data = call.data as Record<string, unknown>;
    assert.equal(data.status, "ACTIVE");
    assert.equal(data.hasPaid, true);
    assert.equal(ledger.recorded.has("evt_paid"), true, "ledger recorded after success");
  });

  void it("invoice.paid reads subscription id from line item when top-level is absent", async () => {
    const ledger: LedgerState = { recorded: new Set(), createCalls: 0 };
    const updateManyLog: UpdateManyLog = { calls: [] };
    const prisma = makeWebhookPrisma({ ledger, updateManyLog });
    const event = {
      id: "evt_paid_line",
      type: "invoice.paid",
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: "in_2",
          object: "invoice",
          subscription: null,
          lines: { data: [{ subscription: "sub_from_line" }] },
        },
      },
    };
    const req = signedRequest(event);
    const res = makeRes();

    await handleStripeWebhook(req, res as unknown as Response, prisma);

    assert.equal(res.statusCode, 200);
    assert.equal(updateManyLog.calls.length, 2);
    const call = updateManyLog.calls[0];
    assert.ok(call);
    const where = call.where as Record<string, unknown>;
    assert.equal(where.stripeSubscriptionId, "sub_from_line");
  });

  void it("redelivery after a successful first delivery is deduped (skip + 200, no reprocess)", async () => {
    const ledger: LedgerState = { recorded: new Set(), createCalls: 0 };
    const updateManyLog: UpdateManyLog = { calls: [] };
    const prisma = makeWebhookPrisma({ ledger, updateManyLog });

    // First delivery succeeds and records the ledger.
    const res1 = makeRes();
    await handleStripeWebhook(signedRequest(invoicePaidEvent("evt_dup", SUB_ID)), res1 as unknown as Response, prisma);
    assert.equal(res1.statusCode, 200);
    assert.equal(updateManyLog.calls.length, 2);
    assert.equal(ledger.recorded.has("evt_dup"), true);

    // Redelivery: deduped via findUnique, processing must NOT run again.
    const res2 = makeRes();
    await handleStripeWebhook(signedRequest(invoicePaidEvent("evt_dup", SUB_ID)), res2 as unknown as Response, prisma);
    assert.equal(res2.statusCode, 200);
    assert.equal(updateManyLog.calls.length, 2, "redelivery must NOT reprocess the event");
  });
});

void describe("handleCheckoutCompleted — status mapping (D4 trial)", () => {
  void it("checkout completed on a trialing sub yields TRIALING (not hardcoded ACTIVE)", async () => {
    const ledger: LedgerState = { recorded: new Set(), createCalls: 0 };
    const upsertLog: { args: Record<string, unknown> | null } = { args: null };

    const prisma = {
      processedWebhookEvent: {
        findUnique: () => Promise.resolve(null),
        create: (args: { data: { id: string } }) => {
          ledger.recorded.add(args.data.id);
          return Promise.resolve(args.data);
        },
      },
      subscription: {
        upsert: (args: Record<string, unknown>) => {
          upsertLog.args = args;
          return Promise.resolve({});
        },
      },
    } as unknown as PrismaClient;

    // Stub the retrieved subscription to report a trial. The price must be a
    // configured plan, otherwise the handler now (correctly) ignores the event.
    process.env.STRIPE_PRICE_STARTER_MONTHLY = "price_starter_trial";
    const stripe = getStripe();
    assert.ok(stripe);
    const now = Math.floor(Date.now() / 1000);
    const trialingSub = {
      id: "sub_trial",
      status: "trialing",
      items: {
        data: [{
          price: { id: "price_starter_trial" },
          current_period_start: now,
          current_period_end: now + 86400 * 7,
        }],
      },
    } as unknown as Stripe.Subscription;
    const originalRetrieve = stripe.subscriptions.retrieve.bind(stripe.subscriptions);
    stripe.subscriptions.retrieve = (() =>
      Promise.resolve(trialingSub)) as unknown as typeof stripe.subscriptions.retrieve;

    try {
      const event = {
        id: "evt_checkout_trial",
        type: "checkout.session.completed",
        created: now,
        data: {
          object: {
            id: "cs_1",
            object: "checkout.session",
            client_reference_id: "user_trial",
            customer: "cus_trial",
            subscription: "sub_trial",
            metadata: {},
          },
        },
      };
      const res = makeRes();
      await handleStripeWebhook(signedRequest(event), res as unknown as Response, prisma);
      assert.equal(res.statusCode, 200);
    } finally {
      stripe.subscriptions.retrieve = originalRetrieve;
    }

    assert.ok(upsertLog.args, "upsert should have been called");
    const create = upsertLog.args.create as Record<string, unknown>;
    const update = upsertLog.args.update as Record<string, unknown>;
    assert.equal(create.status, "TRIALING");
    assert.equal(update.status, "TRIALING");
  });
});
