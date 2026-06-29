import { describe, it } from "node:test";
import assert from "node:assert";
import {
  GetQRCodeInput,
  AddDomainInput,
  CreateWebhookInput,
  CreateBioPageInput,
} from "../schemas";

void describe("billing MCP schemas", () => {
  void describe("GetQRCodeInput", () => {
    void it("validates correct args", () => {
      const result = GetQRCodeInput.safeParse({ slug: "abc123" });
      assert.ok(result.success);
    });

    void it("rejects missing slug", () => {
      const result = GetQRCodeInput.safeParse({});
      assert.ok(!result.success);
    });

    void it("accepts optional fields", () => {
      const result = GetQRCodeInput.safeParse({ slug: "abc", format: "png", size: 512, ecc: "H" });
      assert.ok(result.success);
    });
  });

  void describe("AddDomainInput", () => {
    void it("validates hostname", () => {
      const result = AddDomainInput.safeParse({ hostname: "example.com" });
      assert.ok(result.success);
    });

    void it("rejects empty hostname", () => {
      const result = AddDomainInput.safeParse({ hostname: "" });
      assert.ok(!result.success);
    });
  });

  void describe("CreateWebhookInput", () => {
    void it("validates url and events", () => {
      const result = CreateWebhookInput.safeParse({ url: "https://example.com/hook", events: ["link.created"] });
      assert.ok(result.success);
    });

    void it("rejects empty events", () => {
      const result = CreateWebhookInput.safeParse({ url: "https://example.com/hook", events: [] });
      assert.ok(!result.success);
    });

    void it("rejects invalid url", () => {
      const result = CreateWebhookInput.safeParse({ url: "not-a-url", events: ["link.created"] });
      assert.ok(!result.success);
    });
  });

  void describe("CreateBioPageInput", () => {
    void it("validates required slug", () => {
      const result = CreateBioPageInput.safeParse({ slug: "my-page" });
      assert.ok(result.success);
    });

    void it("rejects empty slug", () => {
      const result = CreateBioPageInput.safeParse({ slug: "" });
      assert.ok(!result.success);
    });

    void it("accepts optional fields", () => {
      const result = CreateBioPageInput.safeParse({ slug: "my-page", theme: "dark", title: "My Bio" });
      assert.ok(result.success);
    });
  });
});
