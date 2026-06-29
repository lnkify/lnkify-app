#!/usr/bin/env node

/**
 * Reads server/src/mcp/schemas.ts textually and generates
 * docs/.vitepress/data/mcp-tools.json — a machine-readable catalog
 * consumed by VitePress build-time data loaders.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..", "..");
const schemasPath = path.join(repoRoot, "server", "src", "mcp", "schemas.ts");
const outPath = path.join(repoRoot, "docs", ".vitepress", "data", "mcp-tools.json");

const src = fs.readFileSync(schemasPath, "utf-8");

// ---- resolve imported schemas from ../validation ----
const validationPath = path.join(repoRoot, "server", "src", "validation.ts");
const validationSrc = fs.readFileSync(validationPath, "utf-8");

const importRe = /import\s*\{([^}]+)\}\s*from\s*"\.\.\/validation"/;
const importMatch = src.match(importRe);
const importedNames = importMatch
  ? importMatch[1].split(",").map((s) => s.trim()).filter(Boolean)
  : [];

function inferZodType(expr) {
  if (expr.includes("z.object(")) return "object";
  if (expr.includes("z.array(")) return "array";
  if (expr.includes("z.enum(")) {
    const em = expr.match(/z\.enum\(\[([^\]]*)\]/);
    return em ? em[1].replace(/\s+/g, " ").trim() : "unknown";
  }
  if (expr.includes("z.string()")) {
    if (expr.includes(".url(")) return "string (URL)";
    return "string";
  }
  if (expr.includes("z.number()")) return "number";
  if (expr.includes("z.boolean()")) return "boolean";
  return "unknown";
}

const knownImportTypes = {};
for (const name of importedNames) {
  const bodyRe = new RegExp(
    `export const ${name}\\s*=\\s*([\\s\\S]*?)(?=\\n\\s*export |$)`,
  );
  const bodyMatch = validationSrc.match(bodyRe);
  if (bodyMatch) {
    knownImportTypes[name] = inferZodType(bodyMatch[1].replace(/\n\s*/g, " "));
  }
}

function findLocalSchemas(srcText) {
  const result = {};
  const re = /(?:export\s+)?const\s+(\w+)\s*=\s*(z\.[\s\S]+?);/g;
  let m;
  while ((m = re.exec(srcText)) !== null) {
    const name = m[1];
    const expr = m[2].replace(/\n\s*/g, " ").trim();
    result[name] = inferZodType(expr);
  }
  return result;
}
const allKnownTypes = { ...knownImportTypes, ...findLocalSchemas(src) };

// ---- textual parser for Zod raw-shape objects ----

/**
 * Extracts a raw-shape block like:
 *
 *   export const FooShape = {
 *     id: z.string(),
 *     target: z.string().url(),
 *     slug: z.string().optional(),
 *   };
 *
 * Returns an array of { name, type, required, description } or null.
 */
function parseShape(srcText, shapeName) {
  const start = srcText.indexOf(`export const ${shapeName} = {`);
  if (start === -1) return null;

  const blockStart = srcText.indexOf("{", start);
  let depth = 0;
  let i = blockStart;
  for (; i < srcText.length; i++) {
    if (srcText[i] === "{") depth++;
    else if (srcText[i] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const body = srcText.slice(blockStart + 1, i);
  if (body.trim() === "") return []; // empty shape

  const fields = [];
  // Match lines like:   id: z.string(),
  const re = /^\s*(\w+)\s*:\s*(.+?),?\s*$/gm;
  let m;
  while ((m = re.exec(body)) !== null) {
    const rawName = m[1];
    const rawExpr = m[2];

    let typeName = "unknown";
    let required = true;
    let description = "";

    if (rawExpr.includes("z.array(")) {
      const inner = rawExpr.slice(rawExpr.indexOf("z.array(") + 8);
      if (inner.includes("z.string()")) typeName = "string[]";
      else if (inner.includes("z.object(") || /(?:Input|Item)\b/.test(inner)) typeName = "object[]";
      else if (inner.includes("z.enum(")) {
        const enumMatch = inner.match(/z\.enum\(\[([^\]]*)\]/);
        if (enumMatch) typeName = `(${enumMatch[1]})[]`;
        else typeName = "array";
      }
      else if (inner.includes("z.union(")) {
        const unionMatch = inner.match(/z\.union\(\[([^\]]*)\]/);
        if (unionMatch) {
          const literalMatches = unionMatch[1].match(/z\.literal\((["'])([^"']*)\1\)/g);
          if (literalMatches) {
            typeName = `(${literalMatches.map(l => {
              const lm = l.match(/z\.literal\((["'])([^"']*)\1\)/);
              return lm ? `"${lm[2]}"` : l;
            }).join(" | ")})[]`;
          } else {
            typeName = "array";
          }
        } else {
          typeName = "array";
        }
      }
      else {
        const varMatch = inner.match(/^(\w+)/);
        if (varMatch && allKnownTypes[varMatch[1]]) {
          const resolved = allKnownTypes[varMatch[1]];
          if (resolved === "object") typeName = "object[]";
          else if (resolved === "string") typeName = "string[]";
          else typeName = `${resolved}[]`;
        } else {
          typeName = "array";
        }
      }
    } else if (rawExpr.includes("z.string()")) {
      typeName = "string";
      if (rawExpr.includes(".url()")) {
        typeName = "string (URL)";
        description = "Destination URL";
      }
    } else if (rawExpr.includes("z.number()")) {
      typeName = "number";
    } else if (rawExpr.includes("z.boolean()")) {
      typeName = "boolean";
    } else if (rawExpr.includes("z.object(")) {
      typeName = "object";
    } else if (rawExpr.includes("z.enum(")) {
      const enumMatch = rawExpr.match(/z\.enum\(\[([^\]]*)\]/);
      if (enumMatch) {
        typeName = enumMatch[1].replace(/\s+/g, " ").trim();
      }
    } else if (rawExpr.includes("z.union(")) {
      const unionMatch = rawExpr.match(/z\.union\(\[([^\]]*)\]/);
      if (unionMatch) {
        const literalMatches = unionMatch[1].match(/z\.literal\((["'])([^"']*)\1\)/g);
        if (literalMatches) {
          typeName = literalMatches.map(l => {
            const lm = l.match(/z\.literal\((["'])([^"']*)\1\)/);
            return lm ? `"${lm[2]}"` : l;
          }).join(" | ");
        }
      }
    }

    if (typeName === "unknown") {
      const baseName = rawExpr.replace(/\.optional\(\)$/, "").trim();
      if (allKnownTypes[baseName]) {
        typeName = allKnownTypes[baseName];
      }
    }

    if (rawExpr.includes(".optional()")) required = false;
    if (rawExpr.includes(".min(") || rawExpr.includes(".max(")) {
      const minMatch = rawExpr.match(/\.min\((\d+)\)/);
      const maxMatch = rawExpr.match(/\.max\((\d+)\)/);
      description = minMatch && maxMatch
        ? `Must contain between ${minMatch[1]} and ${maxMatch[1]} items`
        : "";
    }

    fields.push({ name: rawName, type: typeName, required, description });
  }
  return fields;
}

// ---- tool definitions ----

const tools = [
  {
    name: "whoami",
    description: "Returns the authenticated user's identity.",
    outputDescription: "{ userId: string }",
    idempotent: false,
    shapeName: "WhoamiShape",
  },
  {
    name: "list_lnkifies",
    description: "List all shortlinks owned by the authenticated user.",
    outputDescription: "Array of lnkify objects.",
    idempotent: false,
    shapeName: "ListLnkifiesShape",
  },
  {
    name: "get_lnkify",
    description: "Get a single shortlink by id. Ownership-scoped.",
    outputDescription: "The lnkify object, or { error: string } on failure.",
    idempotent: false,
    shapeName: "GetLnkifyShape",
  },
  {
    name: "create_lnkify",
    description: "Create a new shortlink.",
    outputDescription: "The created lnkify object, or { error: string } on failure.",
    idempotent: true,
    shapeName: "CreateLnkifyShape",
  },
  {
    name: "update_lnkifies",
    description: "Bulk update shortlinks. Ownership-scoped.",
    outputDescription: "Array of per-item results with ok/error.",
    idempotent: true,
    shapeName: "UpdateLnkifiesShape",
  },
  {
    name: "delete_lnkifies",
    description: "Bulk delete shortlinks. Ownership-scoped.",
    outputDescription: "Array of per-item results with index/id/ok/error.",
    idempotent: true,
    shapeName: "DeleteLnkifiesShape",
  },
  {
    name: "get_hit_stats",
    description: "Get click analytics for a shortlink. Ownership-scoped.",
    outputDescription: "{ hitCount: number, hits: [...], byCountry: [...] }",
    idempotent: false,
    shapeName: "GetHitStatsShape",
  },
  {
    name: "get_qr_code",
    description: "Generate a QR code for a shortlink (SVG, PNG, or data URL).",
    outputDescription: "Returns the QR code image data and metadata.",
    idempotent: false,
    shapeName: "GetQRCodeShape",
  },
  {
    name: "add_domain",
    description: "Add a custom domain for branded shortlinks. Requires paid plan.",
    outputDescription: "Returns the created domain with TXT verification token.",
    idempotent: true,
    shapeName: "AddDomainShape",
  },
  {
    name: "verify_domain",
    description: "Verify a custom domain by checking DNS TXT record.",
    outputDescription: "Returns verification status.",
    idempotent: false,
    shapeName: "VerifyDomainShape",
  },
  {
    name: "list_domains",
    description: "List all custom domains for the authenticated user.",
    outputDescription: "Returns the user's domains.",
    idempotent: false,
    shapeName: "ListDomainsShape",
  },
  {
    name: "delete_domain",
    description: "Delete a custom domain.",
    outputDescription: "Returns deletion confirmation.",
    idempotent: false,
    shapeName: "DeleteDomainShape",
  },
  {
    name: "create_webhook",
    description: "Create an outgoing webhook endpoint for link events.",
    outputDescription: "Returns the created webhook.",
    idempotent: true,
    shapeName: "CreateWebhookShape",
  },
  {
    name: "list_webhooks",
    description: "List all webhook endpoints for the authenticated user.",
    outputDescription: "Returns the user's webhooks.",
    idempotent: false,
    shapeName: "ListWebhooksShape",
  },
  {
    name: "delete_webhook",
    description: "Delete a webhook endpoint.",
    outputDescription: "Returns deletion confirmation.",
    idempotent: false,
    shapeName: "DeleteWebhookShape",
  },
  {
    name: "create_bio_page",
    description: "Create a link-in-bio page.",
    outputDescription: "Returns the created bio page.",
    idempotent: true,
    shapeName: "CreateBioPageShape",
  },
  {
    name: "add_bio_link",
    description: "Add a link to a bio page.",
    outputDescription: "Returns the created bio link.",
    idempotent: true,
    shapeName: "AddBioLinkShape",
  },
  {
    name: "list_bio_pages",
    description: "List all bio pages for the authenticated user.",
    outputDescription: "Returns the user's bio pages.",
    idempotent: false,
    shapeName: "ListBioPagesShape",
  },
  {
    name: "get_subscription",
    description: "Get the authenticated user's current subscription details (plan, status, period end).",
    outputDescription: "{ plan: string, status: string, currentPeriodEnd: string, cancelAtPeriodEnd: boolean }",
    idempotent: false,
    shapeName: "GetSubscriptionShape",
  },
  {
    name: "get_usage",
    description: "Get the authenticated user's current billing period usage metrics.",
    outputDescription: "{ linksCreated: number, allowance: number, refillLinks: number, periodStart: string, periodEnd: string }",
    idempotent: false,
    shapeName: "GetUsageShape",
  },
];

const toolsOutput = tools.map((t) => {
  const inputs = parseShape(src, t.shapeName) || [];
  return {
    name: t.name,
    description: t.description,
    inputs,
    outputDescription: t.outputDescription,
    idempotent: t.idempotent,
  };
});

// ---- resources ----

const resources = [
  {
    uri: "lnkify://list",
    description: "Lists all shortlinks owned by the authenticated user (JSON).",
  },
  {
    uri: "lnkify://{id}",
    description: "Detailed view of a single shortlink including hits and by-country aggregation.",
  },
];

const output = {
  tools: toolsOutput,
  resources,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(output, null, 2) + "\n");

console.log(`Generated ${outPath}`);
