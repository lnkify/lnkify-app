import { describe, it } from "node:test";
import assert from "node:assert";
import { PLAN_SEEDS, REFILL_SEEDS } from "../seedPricing";

// Pins the CANONICAL pricing that seeds the DB catalog (the values stripe:sync
// mirrors into live Stripe prices). A typo here ships real mispriced charges,
// so every number is asserted exactly — this restores the guarantee the old
// prices.test.ts gave over the deleted hardcoded BILLING_PLANS/REFILL_PACKS.

function seed(plan: string, interval: string) {
  const row = PLAN_SEEDS.find((p) => p.plan === plan && p.interval === interval);
  assert.ok(row, `missing seed row ${plan}/${interval}`);
  return row;
}

void describe("pricing seed values", () => {
  void it("has exactly the 5 canonical plan rows", () => {
    assert.equal(PLAN_SEEDS.length, 5);
    const keys = PLAN_SEEDS.map((p) => `${p.plan}/${p.interval}`).sort();
    assert.deepEqual(keys, [
      "FREE/MONTHLY",
      "PRO/ANNUAL",
      "PRO/MONTHLY",
      "STARTER/ANNUAL",
      "STARTER/MONTHLY",
    ]);
  });

  void it("FREE is $0 with 25 links", () => {
    const free = seed("FREE", "MONTHLY");
    assert.equal(free.amountCents, 0);
    assert.equal(free.displayPrice, "$0");
    assert.equal(free.linkQuota, 25);
  });

  void it("STARTER monthly is $8.99 with 1000 links", () => {
    const row = seed("STARTER", "MONTHLY");
    assert.equal(row.amountCents, 899);
    assert.equal(row.displayPrice, "$8.99");
    assert.equal(row.displayPerMonth, "$8.99/mo");
    assert.equal(row.yearlyTotal, "$89.99/yr");
    assert.equal(row.linkQuota, 1000);
  });

  void it("STARTER annual is $89.99 ($7.50/mo) with 1000 links", () => {
    const row = seed("STARTER", "ANNUAL");
    assert.equal(row.amountCents, 8999);
    assert.equal(row.displayPrice, "$89.99");
    assert.equal(row.displayPerMonth, "$7.50/mo");
    assert.equal(row.linkQuota, 1000);
  });

  void it("PRO monthly is $38.99 with 7500 links", () => {
    const row = seed("PRO", "MONTHLY");
    assert.equal(row.amountCents, 3899);
    assert.equal(row.displayPrice, "$38.99");
    assert.equal(row.displayPerMonth, "$38.99/mo");
    assert.equal(row.yearlyTotal, "$389.99/yr");
    assert.equal(row.linkQuota, 7500);
  });

  void it("PRO annual is $389.99 ($32.50/mo) with 7500 links", () => {
    const row = seed("PRO", "ANNUAL");
    assert.equal(row.amountCents, 38999);
    assert.equal(row.displayPrice, "$389.99");
    assert.equal(row.displayPerMonth, "$32.50/mo");
    assert.equal(row.linkQuota, 7500);
  });

  void it("monthly and annual link quotas agree per plan", () => {
    for (const plan of ["STARTER", "PRO"]) {
      assert.equal(seed(plan, "MONTHLY").linkQuota, seed(plan, "ANNUAL").linkQuota, plan);
    }
  });

  void it("refill packs are STARTER 500/$4.49 and PRO 1250/$6.49", () => {
    const starter = REFILL_SEEDS.find((r) => r.plan === "STARTER");
    const pro = REFILL_SEEDS.find((r) => r.plan === "PRO");
    assert.ok(starter && pro);
    assert.equal(starter.links, 500);
    assert.equal(starter.cents, 449);
    assert.equal(starter.display, "$4.49");
    assert.equal(pro.links, 1250);
    assert.equal(pro.cents, 649);
    assert.equal(pro.display, "$6.49");
  });

  void it("every plan row has a description and features", () => {
    for (const p of PLAN_SEEDS) {
      assert.ok(p.description.length > 0, `${p.plan}/${p.interval} description`);
      assert.ok(p.features.length > 0, `${p.plan}/${p.interval} features`);
    }
  });
});
