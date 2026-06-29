import { describe, it } from "node:test";
import assert from "node:assert";
import {
  CreateLnkifyInput,
  GetLnkifyInput,
  UpdateLnkifiesInput,
  GetHitStatsInput,
  GetQRCodeInput,
  AddDomainInput,
  VerifyDomainInput,
  DeleteDomainInput,
  CreateWebhookInput,
  DeleteWebhookInput,
  CreateBioPageInput,
  AddBioLinkInput,
} from "../schemas";

void describe("MCP Schemas", () => {
  void describe("CreateLnkifyInput", () => {
    void it("accepts valid input", () => {
      const result = CreateLnkifyInput.parse({ target: "https://example.com" });
      assert.equal(result.target, "https://example.com");
    });

    void it("rejects invalid URL", () => {
      assert.throws(() => CreateLnkifyInput.parse({ target: "not-a-url" }));
    });

    void it("accepts optional slug", () => {
      const result = CreateLnkifyInput.parse({ target: "https://example.com", slug: "my-slug" });
      assert.equal(result.slug, "my-slug");
    });
  });

  void describe("GetLnkifyInput", () => {
    void it("accepts valid id", () => {
      const result = GetLnkifyInput.parse({ id: "abc123" });
      assert.equal(result.id, "abc123");
    });
  });

  void describe("UpdateLnkifiesInput", () => {
    void it("accepts valid update inputs", () => {
      const result = UpdateLnkifiesInput.parse({
        inputs: [{ id: "1", target: "https://new.com" }],
      });
      assert.equal(result.inputs.length, 1);
    });

    void it("rejects empty inputs", () => {
      assert.throws(() => UpdateLnkifiesInput.parse({ inputs: [] }));
    });
  });

  void describe("GetHitStatsInput", () => {
    void it("accepts valid id", () => {
      const result = GetHitStatsInput.parse({ id: "stats-id" });
      assert.equal(result.id, "stats-id");
    });
  });

  void describe("GetQRCodeInput", () => {
    void it("accepts valid slug", () => {
      const result = GetQRCodeInput.parse({ slug: "abc123" });
      assert.equal(result.slug, "abc123");
    });

    void it("rejects missing slug", () => {
      assert.throws(() => GetQRCodeInput.parse({}));
    });

    void it("accepts optional fields", () => {
      const result = GetQRCodeInput.parse({ slug: "abc", format: "png", size: 512, ecc: "H" });
      assert.equal(result.slug, "abc");
      assert.equal(result.format, "png");
      assert.equal(result.size, 512);
      assert.equal(result.ecc, "H");
    });
  });

  void describe("AddDomainInput", () => {
    void it("accepts valid hostname", () => {
      const result = AddDomainInput.parse({ hostname: "example.com" });
      assert.equal(result.hostname, "example.com");
    });

    void it("rejects empty hostname", () => {
      assert.throws(() => AddDomainInput.parse({ hostname: "" }));
    });
  });

  void describe("VerifyDomainInput", () => {
    void it("accepts valid id", () => {
      const result = VerifyDomainInput.parse({ id: "domain-1" });
      assert.equal(result.id, "domain-1");
    });
  });

  void describe("DeleteDomainInput", () => {
    void it("accepts valid id", () => {
      const result = DeleteDomainInput.parse({ id: "domain-1" });
      assert.equal(result.id, "domain-1");
    });
  });

  void describe("CreateWebhookInput", () => {
    void it("accepts valid url and events", () => {
      const result = CreateWebhookInput.parse({ url: "https://example.com/hook", events: ["link.created"] });
      assert.equal(result.url, "https://example.com/hook");
      assert.equal(result.events.length, 1);
    });

    void it("rejects empty events", () => {
      assert.throws(() => CreateWebhookInput.parse({ url: "https://example.com/hook", events: [] }));
    });

    void it("rejects invalid url", () => {
      assert.throws(() => CreateWebhookInput.parse({ url: "not-a-url", events: ["link.created"] }));
    });
  });

  void describe("DeleteWebhookInput", () => {
    void it("accepts valid id", () => {
      const result = DeleteWebhookInput.parse({ id: "webhook-1" });
      assert.equal(result.id, "webhook-1");
    });
  });

  void describe("CreateBioPageInput", () => {
    void it("accepts valid slug", () => {
      const result = CreateBioPageInput.parse({ slug: "my-page" });
      assert.equal(result.slug, "my-page");
    });

    void it("rejects empty slug", () => {
      assert.throws(() => CreateBioPageInput.parse({ slug: "" }));
    });

    void it("accepts optional fields", () => {
      const result = CreateBioPageInput.parse({ slug: "my-page", theme: "dark", title: "My Bio" });
      assert.equal(result.theme, "dark");
      assert.equal(result.title, "My Bio");
    });
  });

  void describe("AddBioLinkInput", () => {
    void it("accepts valid input", () => {
      const result = AddBioLinkInput.parse({ bioPageId: "bp-1", url: "https://example.com" });
      assert.equal(result.bioPageId, "bp-1");
      assert.equal(result.url, "https://example.com");
    });

    void it("accepts optional label and order", () => {
      const result = AddBioLinkInput.parse({ bioPageId: "bp-1", url: "https://example.com", label: "My Site", order: 1 });
      assert.equal(result.label, "My Site");
      assert.equal(result.order, 1);
    });
  });
});
