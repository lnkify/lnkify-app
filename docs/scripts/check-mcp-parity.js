#!/usr/bin/env node

/**
 * Fails if the set of MCP tools the server registers (via `defineTool`) differs
 * from the set documented in .vitepress/data/mcp-tools.json. The docs generator
 * (generate-mcp.js) hand-maintains the tool list, so this guard catches a tool
 * added or removed server-side without a matching docs update. Run in CI after
 * `pnpm run generate`.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverMcpDir = path.resolve(__dirname, "..", "..", "server", "src", "mcp");
const generatedPath = path.resolve(__dirname, "..", ".vitepress", "data", "mcp-tools.json");

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      out.push(...walk(p));
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      out.push(p);
    }
  }
  return out;
}

const serverTools = new Set();
const defineToolRe = /defineTool\(\s*server\s*,\s*"([a-z_]+)"/g;
for (const file of walk(serverMcpDir)) {
  const src = fs.readFileSync(file, "utf8");
  let m;
  while ((m = defineToolRe.exec(src))) serverTools.add(m[1]);
}

if (serverTools.size === 0) {
  console.error("check-mcp-parity: found no server tools — is the server path correct?");
  process.exit(1);
}

const generated = JSON.parse(fs.readFileSync(generatedPath, "utf8"));
const docTools = new Set((generated.tools || []).map((t) => t.name));

const missingInDocs = [...serverTools].filter((t) => !docTools.has(t)).sort();
const extraInDocs = [...docTools].filter((t) => !serverTools.has(t)).sort();

if (missingInDocs.length || extraInDocs.length) {
  console.error("MCP tool docs are out of sync with the server (generate-mcp.js).");
  if (missingInDocs.length) console.error("  In server but missing from docs:", missingInDocs.join(", "));
  if (extraInDocs.length) console.error("  Documented but not in server:", extraInDocs.join(", "));
  process.exit(1);
}

console.log(`check-mcp-parity: OK — ${serverTools.size} MCP tools match between server and docs.`);
