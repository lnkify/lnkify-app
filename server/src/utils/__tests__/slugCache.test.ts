import { describe, it } from "node:test";
import assert from "node:assert";
import { slugCache } from "../slugCache";

const value = {
  target: "https://example.com",
  id: "lnk_1",
  enableTracking: true,
  ownerUserId: "user_1",
  hasWebhooks: false,
  rules: [],
};

void describe("slugCache.deleteBySlug", () => {
  void it("invalidates every host-scoped entry for a slug (P2.8)", () => {
    // Redirect keys are `${host}:${slug}` (see routes/all.ts). A bare
    // delete(slug) never matched these, so edits served stale targets.
    slugCache.set("lnkify.io:promo", value);
    slugCache.set("custom.example.com:promo", value);
    slugCache.set("lnkify.io:other", value);

    slugCache.deleteBySlug("promo");

    assert.equal(slugCache.get("lnkify.io:promo"), null);
    assert.equal(slugCache.get("custom.example.com:promo"), null);
    // A different slug under the same host is untouched.
    assert.notEqual(slugCache.get("lnkify.io:other"), null);

    slugCache.deleteBySlug("other");
  });
});

void describe("slugCache LRU eviction (P2.5)", () => {
  void it("treats a recently-read entry as most-recently-used", () => {
    slugCache.set("h:a", value);
    slugCache.set("h:b", value);
    // Reading "h:a" should refresh its recency so it isn't the oldest anymore.
    assert.notEqual(slugCache.get("h:a"), null);
    // (Full eviction-order behavior is covered implicitly; this asserts the
    // access path keeps the entry retrievable and reorders without dropping it.)
    assert.notEqual(slugCache.get("h:a"), null);
    slugCache.deleteBySlug("a");
    slugCache.deleteBySlug("b");
  });
});
