import { describe, it } from "node:test";
import assert from "node:assert";
import { BILLING_PLANS, REFILL_PACKS } from "../prices";

void describe("prices", () => {
  void it("has pricing for FREE, STARTER, PRO", () => {
    const plans = new Set(BILLING_PLANS.map(p => p.plan));
    assert.ok(plans.has("FREE"));
    assert.ok(plans.has("STARTER"));
    assert.ok(plans.has("PRO"));
  });

  void it("has monthly and annual intervals for paid plans", () => {
    const starterPlans = BILLING_PLANS.filter(p => p.plan === "STARTER");
    assert.equal(starterPlans.length, 2);
    const intervals = starterPlans.map(p => p.interval).sort();
    assert.deepEqual(intervals, ["annual", "monthly"]);
  });

  void it("refill packs have correct sizes and prices", () => {
    assert.equal(REFILL_PACKS.STARTER.links, 500);
    assert.equal(REFILL_PACKS.STARTER.cents, 449);
    assert.equal(REFILL_PACKS.PRO.links, 1250);
    assert.equal(REFILL_PACKS.PRO.cents, 649);
  });

  void it("FREE refill pack is zero", () => {
    assert.equal(REFILL_PACKS.FREE.links, 0);
    assert.equal(REFILL_PACKS.FREE.cents, 0);
  });

  void it("STARTER monthly display price is $8.99", () => {
    const monthly = BILLING_PLANS.find(p => p.plan === "STARTER" && p.interval === "monthly");
    assert.ok(monthly);
    assert.equal(monthly.displayPrice, "$8.99");
    assert.equal(monthly.displayPerMonth, "$8.99/mo");
    assert.equal(monthly.yearlyTotal, "$89.99/yr");
  });

  void it("STARTER annual display price is $89.99", () => {
    const annual = BILLING_PLANS.find(p => p.plan === "STARTER" && p.interval === "annual");
    assert.ok(annual);
    assert.equal(annual.displayPrice, "$89.99");
    assert.equal(annual.displayPerMonth, "$7.50/mo");
  });

  void it("PRO monthly display price is $38.99", () => {
    const monthly = BILLING_PLANS.find(p => p.plan === "PRO" && p.interval === "monthly");
    assert.ok(monthly);
    assert.equal(monthly.displayPrice, "$38.99");
    assert.equal(monthly.displayPerMonth, "$38.99/mo");
    assert.equal(monthly.yearlyTotal, "$389.99/yr");
  });

  void it("PRO annual display price is $389.99", () => {
    const annual = BILLING_PLANS.find(p => p.plan === "PRO" && p.interval === "annual");
    assert.ok(annual);
    assert.equal(annual.displayPrice, "$389.99");
    assert.equal(annual.displayPerMonth, "$32.50/mo");
  });

  void it("refill packs have correct display values", () => {
    assert.equal(REFILL_PACKS.STARTER.display, "$4.49");
    assert.equal(REFILL_PACKS.PRO.display, "$6.49");
    assert.equal(REFILL_PACKS.FREE.display, "$0");
  });

  void it("STARTER links count is 1000", () => {
    const starter = BILLING_PLANS.find(p => p.plan === "STARTER" && p.interval === "monthly");
    assert.ok(starter);
    assert.equal(starter.links, 1000);
  });

  void it("PRO links count is 7500", () => {
    const pro = BILLING_PLANS.find(p => p.plan === "PRO" && p.interval === "monthly");
    assert.ok(pro);
    assert.equal(pro.links, 7500);
  });

  void it("FREE has no priceId", () => {
    const free = BILLING_PLANS.find(p => p.plan === "FREE");
    assert.ok(free);
    assert.equal(free.priceId, undefined);
  });
});
