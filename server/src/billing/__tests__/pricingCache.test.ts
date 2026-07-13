import { describe, it, beforeEach } from "node:test";
import assert from "node:assert";
import {
  __setPricingSnapshotForTest,
  getBillingPlans,
  getRefillPack,
  getPlanLinkQuota,
  planForPriceId,
  getAllowedPriceIds,
  type BillingPlanPrice,
} from "../pricingCache";

const PLANS: BillingPlanPrice[] = [
  { plan: "FREE", interval: "monthly", priceId: undefined, amountCents: 0, displayPrice: "$0", displayPerMonth: "$0/mo", links: 25, description: "d", features: [] },
  { plan: "STARTER", interval: "monthly", priceId: "price_sm", amountCents: 899, displayPrice: "$8.99", displayPerMonth: "$8.99/mo", yearlyTotal: "$89.99/yr", links: 1000, description: "d", features: [] },
  { plan: "STARTER", interval: "annual", priceId: "price_sa", amountCents: 8999, displayPrice: "$89.99", displayPerMonth: "$7.50/mo", yearlyTotal: "$89.99/yr", links: 1000, description: "d", features: [] },
  { plan: "PRO", interval: "monthly", priceId: "price_pm", amountCents: 3899, displayPrice: "$38.99", displayPerMonth: "$38.99/mo", yearlyTotal: "$389.99/yr", links: 7500, description: "d", features: [] },
  { plan: "PRO", interval: "annual", priceId: "price_pa", amountCents: 38999, displayPrice: "$389.99", displayPerMonth: "$32.50/mo", yearlyTotal: "$389.99/yr", links: 7500, description: "d", features: [] },
];

beforeEach(() => {
  __setPricingSnapshotForTest({
    plans: PLANS,
    refills: {
      FREE: { links: 0, cents: 0, display: "$0" },
      STARTER: { links: 500, cents: 449, display: "$4.49", priceId: "price_rs" },
      PRO: { links: 1250, cents: 649, display: "$6.49", priceId: "price_rp" },
    },
    linkQuota: { FREE: 25, STARTER: 1000, PRO: 7500 },
    byPriceId: new Map<string, "FREE" | "STARTER" | "PRO">([
      ["price_sm", "STARTER"],
      ["price_sa", "STARTER"],
      ["price_pm", "PRO"],
      ["price_pa", "PRO"],
    ]),
    allowedPriceIds: new Set(["price_sm", "price_sa", "price_pm", "price_pa"]),
  });
});

void describe("pricingCache", () => {
  void it("serves plans for FREE, STARTER, PRO", () => {
    const plans = new Set(getBillingPlans().map((p) => p.plan));
    assert.ok(plans.has("FREE"));
    assert.ok(plans.has("STARTER"));
    assert.ok(plans.has("PRO"));
  });

  void it("has monthly and annual intervals for paid plans", () => {
    const starter = getBillingPlans().filter((p) => p.plan === "STARTER");
    assert.equal(starter.length, 2);
    assert.deepEqual(starter.map((p) => p.interval).sort(), ["annual", "monthly"]);
  });

  void it("refill packs have correct sizes, prices, and display", () => {
    assert.deepEqual(
      { links: getRefillPack("STARTER").links, cents: getRefillPack("STARTER").cents, display: getRefillPack("STARTER").display },
      { links: 500, cents: 449, display: "$4.49" },
    );
    assert.deepEqual(
      { links: getRefillPack("PRO").links, cents: getRefillPack("PRO").cents, display: getRefillPack("PRO").display },
      { links: 1250, cents: 649, display: "$6.49" },
    );
    assert.equal(getRefillPack("FREE").links, 0);
    assert.equal(getRefillPack("FREE").display, "$0");
  });

  void it("exposes link quotas per plan", () => {
    assert.equal(getPlanLinkQuota("FREE"), 25);
    assert.equal(getPlanLinkQuota("STARTER"), 1000);
    assert.equal(getPlanLinkQuota("PRO"), 7500);
  });

  void it("planForPriceId maps configured price ids to their plan", () => {
    assert.equal(planForPriceId("price_sm"), "STARTER");
    assert.equal(planForPriceId("price_pa"), "PRO");
    assert.equal(planForPriceId("price_unknown"), null);
    assert.equal(planForPriceId(null), null);
  });

  void it("getAllowedPriceIds contains only configured subscription prices", () => {
    const allowed = getAllowedPriceIds();
    assert.ok(allowed.has("price_sm"));
    assert.ok(allowed.has("price_pa"));
    assert.ok(!allowed.has("price_unknown"));
  });

  void it("FREE plan has no priceId", () => {
    const free = getBillingPlans().find((p) => p.plan === "FREE");
    assert.ok(free);
    assert.equal(free.priceId, undefined);
  });
});
