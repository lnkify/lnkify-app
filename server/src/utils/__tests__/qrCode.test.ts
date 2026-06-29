import { describe, it } from "node:test";
import assert from "node:assert";
import { generateQRCode } from "../qrCode";

void describe("qrCode", () => {
  void it("generates SVG by default", async () => {
    const result = await generateQRCode("https://example.com");
    assert.ok(typeof result === "string");
    assert.ok(result.includes("<svg"));
  });

  void it("generates PNG data URL", async () => {
    const result = await generateQRCode("https://example.com", "png");
    assert.ok(result.startsWith("data:image/png;base64,"));
  });

  void it("respects size parameter", async () => {
    const svg = await generateQRCode("https://example.com", "svg", 128);
    assert.ok(svg.includes('width="128"') || svg.includes('width="128px"'));
  });

  void it("clamps size to min 64", async () => {
    const svg = await generateQRCode("https://example.com", "svg", 1);
    assert.ok(svg.includes('width="64"') || svg.includes('width="64px"'));
  });

  void it("clamps size to max 1024", async () => {
    const svg = await generateQRCode("https://example.com", "svg", 5000);
    assert.ok(svg.includes('width="1024"') || svg.includes('width="1024px"'));
  });
});
