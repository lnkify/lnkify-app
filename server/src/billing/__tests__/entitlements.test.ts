import { describe, it, before } from "node:test";
import assert from "node:assert";
import { PLAN_FEATURES, FeatureNotInPlanError } from "../entitlements";
import { effectivePlan, getEntitlements } from "../quota";
import { __setPricingSnapshotForTest } from "../pricingCache";

// Link quotas now come from the DB pricing catalog via the cache; seed it so
// getEntitlements can merge monthlyLinkQuota. Feature flags come from PLAN_FEATURES.
before(() => {
  __setPricingSnapshotForTest({ linkQuota: { FREE: 25, STARTER: 1000, PRO: 7500 } });
});

const ent = (plan: "FREE" | "STARTER" | "PRO") =>
  getEntitlements({ plan, status: "ACTIVE", currentPeriodEnd: null });

void describe("entitlements", () => {
  void it("FREE plan has correct limits", () => {
    const free = ent("FREE");
    assert.equal(free.monthlyLinkQuota, 25);
    assert.equal(PLAN_FEATURES.FREE.apiAccess, false);
    assert.equal(PLAN_FEATURES.FREE.mcpAccess, false);
    assert.equal(PLAN_FEATURES.FREE.customDomains, 0);
    assert.equal(PLAN_FEATURES.FREE.analyticsRetentionDays, 90);
  });

  void it("STARTER plan has correct limits", () => {
    const starter = ent("STARTER");
    assert.equal(starter.monthlyLinkQuota, 1000);
    assert.equal(PLAN_FEATURES.STARTER.apiAccess, true);
    assert.equal(PLAN_FEATURES.STARTER.mcpAccess, true);
    assert.equal(PLAN_FEATURES.STARTER.customDomains, 1);
    assert.equal(PLAN_FEATURES.STARTER.analyticsRetentionDays, 365);
  });

  void it("PRO plan has correct limits", () => {
    const pro = ent("PRO");
    assert.equal(pro.monthlyLinkQuota, 7500);
    assert.equal(PLAN_FEATURES.PRO.apiAccess, true);
    assert.equal(PLAN_FEATURES.PRO.mcpAccess, true);
    assert.equal(PLAN_FEATURES.PRO.customDomains, 5);
    assert.equal(PLAN_FEATURES.PRO.analyticsRetentionDays, 730);
  });

  void it("effectivePlan returns plan for ACTIVE status", () => {
    assert.equal(effectivePlan({ plan: "PRO", status: "ACTIVE", currentPeriodEnd: null }), "PRO");
  });

  void it("effectivePlan returns plan for TRIALING status", () => {
    assert.equal(effectivePlan({ plan: "STARTER", status: "TRIALING", currentPeriodEnd: null }), "STARTER");
  });

  void it("effectivePlan returns plan for PAST_DUE within grace", () => {
    const future = new Date(Date.now() + 86400000);
    assert.equal(effectivePlan({ plan: "STARTER", status: "PAST_DUE", currentPeriodEnd: future }), "STARTER");
  });

  void it("effectivePlan returns FREE for PAST_DUE beyond grace", () => {
    const past = new Date(Date.now() - 10 * 86400000);
    assert.equal(effectivePlan({ plan: "STARTER", status: "PAST_DUE", currentPeriodEnd: past }), "FREE");
  });

  void it("effectivePlan returns FREE for CANCELED", () => {
    assert.equal(effectivePlan({ plan: "PRO", status: "CANCELED", currentPeriodEnd: null }), "FREE");
  });

  void it("effectivePlan returns FREE for UNPAID", () => {
    assert.equal(effectivePlan({ plan: "STARTER", status: "UNPAID", currentPeriodEnd: null }), "FREE");
  });

  void it("effectivePlan returns FREE for INCOMPLETE", () => {
    assert.equal(effectivePlan({ plan: "STARTER", status: "INCOMPLETE", currentPeriodEnd: null }), "FREE");
  });

  void it("effectivePlan returns FREE for INCOMPLETE_EXPIRED", () => {
    assert.equal(effectivePlan({ plan: "PRO", status: "INCOMPLETE_EXPIRED", currentPeriodEnd: null }), "FREE");
  });

  void it("effectivePlan returns FREE for PAUSED", () => {
    assert.equal(effectivePlan({ plan: "STARTER", status: "PAUSED", currentPeriodEnd: null }), "FREE");
  });

  void it("effectivePlan returns FREE for PAST_DUE at exact grace boundary", () => {
    const edge = new Date(Date.now() - 3 * 86400000 - 1000);
    assert.equal(effectivePlan({ plan: "STARTER", status: "PAST_DUE", currentPeriodEnd: edge }), "FREE");
  });

  void it("effectivePlan returns FREE for PAST_DUE with null currentPeriodEnd", () => {
    assert.equal(effectivePlan({ plan: "PRO", status: "PAST_DUE", currentPeriodEnd: null }), "FREE");
  });
});

void describe("FeatureNotInPlanError", () => {
  void it("has code FEATURE_NOT_IN_PLAN", () => {
    const err = new FeatureNotInPlanError("feature not available");
    assert.equal(err.code, "FEATURE_NOT_IN_PLAN");
  });

  void it("is an instance of Error with correct name", () => {
    const err = new FeatureNotInPlanError("test");
    assert.ok(err instanceof Error);
    assert.equal(err.name, "FeatureNotInPlanError");
    assert.equal(err.message, "test");
  });
});
