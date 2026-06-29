import { describe, it } from "node:test";
import assert from "node:assert";
import { renderLlmsTxt, renderLlmsFullTxt } from "../llms";

const sampleTools = [
  { name: "list_lnkifies", description: "List all shortlinks." },
  { name: "create_lnkify", description: "Create a new shortlink." },
  { name: "get_hit_stats", description: "Get click analytics for a shortlink." },
];

const testUrls = {
  mcp: "https://mcp.lnkify.io/",
  graphql: "https://lnkify.io/graphql",
  app: "https://app.lnkify.io",
  docs: "https://docs.lnkify.io",
  base: "https://lnkify.io",
};

void describe("llms.txt", () => {
  void it("renders tool listing", () => {
    const result = renderLlmsTxt(sampleTools, testUrls);
    assert.ok(result.includes("# lnkify"));
    assert.ok(result.includes("list_lnkifies"));
    assert.ok(result.includes("create_lnkify"));
    assert.ok(result.includes("get_hit_stats"));
  });

  void it("includes MCP endpoint reference", () => {
    const result = renderLlmsTxt(sampleTools, testUrls);
    assert.ok(result.includes("mcp.lnkify.io"));
    assert.ok(result.includes("x-api-key"));
  });
});

void describe("llms-full.txt", () => {
  void it("renders full reference", () => {
    const result = renderLlmsFullTxt(sampleTools, testUrls);
    assert.ok(result.includes("# lnkify — Full Reference"));
    assert.ok(result.includes("list_lnkifies"));
  });
});
