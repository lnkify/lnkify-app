import { describe, it } from "node:test";
import assert from "node:assert";
import { generateApiKey, hashApiKey } from "../apiKey";

process.env.APIKEY_PEPPER = "test-pepper-do-not-use-in-prod00";

void describe("generateApiKey", () => {
  void it("generates a key matching the expected format", () => {
    const { secret, prefix, last4 } = generateApiKey();
    assert.match(secret, /^lf_live_[0-9A-Za-z]{31,33}$/);
    assert.equal(prefix, "lf_live_" + secret.slice(8, 14));
    assert.equal(last4, secret.slice(-4));
  });

  void it("produces different keys on successive calls", () => {
    const a = generateApiKey();
    const b = generateApiKey();
    assert.notEqual(a.secret, b.secret);
    assert.notEqual(a.hashedKey, b.hashedKey);
  });

  void it("never stores the plaintext secret", () => {
    const { secret, hashedKey } = generateApiKey();
    assert.notEqual(secret, hashedKey);
  });
});

void describe("hashApiKey", () => {
  void it("is deterministic", () => {
    const secret = "lf_live_TestSecret123";
    const a = hashApiKey(secret);
    const b = hashApiKey(secret);
    assert.equal(a, b);
  });

  void it("produces different results for different inputs", () => {
    const a = hashApiKey("lf_live_SecretA");
    const b = hashApiKey("lf_live_SecretB");
    assert.notEqual(a, b);
  });

  void it("returns a 64-char hex string", () => {
    const result = hashApiKey("lf_live_TestInput");
    assert.match(result, /^[0-9a-f]{64}$/);
  });
});
