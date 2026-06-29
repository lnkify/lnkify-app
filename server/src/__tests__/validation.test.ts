import { describe, it } from "node:test";
import assert from "node:assert";
import { bioLinkUrlSchema, targetUrlSchema, customSlugSchema, emailSchema, passwordSchema } from "../validation";

void describe("bioLinkUrlSchema", () => {
  void it("accepts http(s) and mailto", () => {
    assert.equal(bioLinkUrlSchema.parse("https://example.com"), "https://example.com");
    assert.equal(bioLinkUrlSchema.parse("http://example.com/x"), "http://example.com/x");
    assert.equal(bioLinkUrlSchema.parse("mailto:hi@example.com"), "mailto:hi@example.com");
  });

  void it("rejects javascript: and data: (stored XSS vectors)", () => {
    assert.throws(() => bioLinkUrlSchema.parse("javascript:alert(1)"));
    assert.throws(() => bioLinkUrlSchema.parse("data:text/html,<script>alert(1)</script>"));
    assert.throws(() => bioLinkUrlSchema.parse("not a url"));
  });
});

void describe("targetUrlSchema", () => {
  void it("requires absolute http(s) and rejects other schemes", () => {
    assert.ok(targetUrlSchema.parse("https://example.com"));
    assert.throws(() => targetUrlSchema.parse("javascript:alert(1)"));
    assert.throws(() => targetUrlSchema.parse("/relative/path"));
  });
});

void describe("customSlugSchema", () => {
  void it("rejects reserved names and bad charsets", () => {
    assert.ok(customSlugSchema.parse("my-link_1"));
    assert.throws(() => customSlugSchema.parse("graphql"));
    assert.throws(() => customSlugSchema.parse("has space"));
    assert.throws(() => customSlugSchema.parse("at@sign"));
  });
});

void describe("emailSchema / passwordSchema", () => {
  void it("normalizes email and enforces password policy", () => {
    assert.equal(emailSchema.parse("  MixedCase@Example.COM "), "mixedcase@example.com");
    assert.throws(() => emailSchema.parse("not-an-email"));
    assert.ok(passwordSchema.parse("password123"));
    assert.throws(() => passwordSchema.parse("short1"));
    assert.throws(() => passwordSchema.parse("nodigitshere"));
  });
});
