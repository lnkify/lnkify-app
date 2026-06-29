import { z } from "zod";
import type { ZodRawShape } from "zod";

export interface ToolInfo {
  name: string;
  description: string;
  /** Optional Zod raw shape for the tool's input — rendered into llms-full.txt. */
  inputShape?: ZodRawShape;
}

const registeredTools: ToolInfo[] = [];

export function registerToolInfo(info: ToolInfo): void {
  if (registeredTools.some((t) => t.name === info.name)) return;
  registeredTools.push(info);
}

export function clearToolRegistry(): void {
  registeredTools.length = 0;
}

export function getRegisteredTools(): ToolInfo[] {
  return registeredTools;
}

// Public URLs advertised in llms.txt. Injected from env so self-hosted/staging
// deployments advertise their own endpoints instead of the hosted SaaS.
export interface LlmsUrls {
  mcp: string;     // remote MCP server origin (trailing slash)
  graphql: string; // GraphQL endpoint
  app: string;     // dashboard origin
  docs: string;    // docs origin
  base: string;    // public apex origin
}

export function renderLlmsTxt(tools: ToolInfo[], urls: LlmsUrls): string {
  return `# lnkify

> lnkify is a URL shortener with a GraphQL API and a remote Model Context Protocol (MCP)
> server. AI agents can create, list, update, and delete shortlinks and read click
> analytics, authenticating with an lnkify API key.

The MCP server speaks Streamable HTTP at ${urls.mcp} (POST JSON-RPC to the root:
\`initialize\`, then \`tools/list\` / \`tools/call\`). Authenticate with an API key created in the
dashboard, sent as \`x-api-key: lf_live_…\` or \`Authorization: Bearer lf_live_…\`. Every call
acts as the key's owner and is rate-limited per key.

## MCP

- [MCP endpoint](${urls.mcp}): Streamable HTTP MCP server (root = the MCP path).
- [Connecting a client](${urls.docs}/developer/mcp/): auth, session lifecycle, examples.
- [Tool catalog](${urls.docs}/developer/mcp/tools): full input/output schemas per tool.

## Tools

${tools.map((t) => `- \`${t.name}\` — ${t.description}`).join("\n")}

## API

- [GraphQL endpoint](${urls.graphql}): the API the MCP tools wrap.
- [API key management](${urls.app}/dash): create and revoke keys.

## Optional

- [llms-full.txt](${urls.base}/llms-full.txt): expanded reference — full tool schemas,
  argument shapes, and worked request/response examples.
`;
}

/** Describe a single Zod field for human-readable schema rendering. */
function describeField(name: string, schema: z.ZodTypeAny, indent = ""): string {
  let current: z.ZodTypeAny = schema;
  let optional = false;

  // Unwrap optional / default / nullable wrappers to reach the inner type.
  while (
    current instanceof z.ZodOptional ||
    current instanceof z.ZodDefault ||
    current instanceof z.ZodNullable
  ) {
    if (current instanceof z.ZodOptional) optional = true;
    current = current._def.innerType as z.ZodTypeAny;
  }

  const suffix = optional ? " (optional)" : "";

  if (current instanceof z.ZodString) {
    const checks: string[] = [];
    for (const check of current._def.checks) {
      if (check.kind === "min") checks.push(`min=${check.value}`);
      else if (check.kind === "max") checks.push(`max=${check.value}`);
      else if (check.kind === "regex") checks.push(`regex`);
      else if (check.kind === "url") checks.push("url");
      else if (check.kind === "email") checks.push("email");
      else if (check.kind === "uuid") checks.push("uuid");
    }
    const details = checks.length > 0 ? ` (${checks.join(", ")})` : "";
    return `${indent}- \`${name}\`${suffix}: string${details}`;
  }

  if (current instanceof z.ZodNumber) {
    const checks: string[] = [];
    for (const check of current._def.checks) {
      if (check.kind === "min") checks.push(`min=${check.value}`);
      else if (check.kind === "max") checks.push(`max=${check.value}`);
      else if (check.kind === "int") checks.push("integer");
    }
    const details = checks.length > 0 ? ` (${checks.join(", ")})` : "";
    return `${indent}- \`${name}\`${suffix}: number${details}`;
  }

  if (current instanceof z.ZodBoolean) {
    return `${indent}- \`${name}\`${suffix}: boolean`;
  }

  if (current instanceof z.ZodEnum) {
    const values = current._def.values as readonly string[];
    return `${indent}- \`${name}\`${suffix}: enum(${values.join(" | ")})`;
  }

  if (current instanceof z.ZodLiteral) {
    const val = typeof current._def.value === "string" ? `"${current._def.value}"` : String(current._def.value);
    return `${indent}- \`${name}\`${suffix}: literal(${val})`;
  }

  if (current instanceof z.ZodUnion) {
    const opts = current._def.options as z.ZodTypeAny[];
    if (opts.every((o) => o instanceof z.ZodLiteral)) {
      const values = opts.map((o) => {
        const v = (o as z.ZodLiteral<unknown>)._def.value;
        return typeof v === "string" ? `"${v}"` : String(v);
      });
      return `${indent}- \`${name}\`${suffix}: enum(${values.join(" | ")})`;
    }
    const inner = opts.map((o) => describeField("", o, "")).join(" | ");
    return `${indent}- \`${name}\`${suffix}: ${inner}`;
  }

  if (current instanceof z.ZodArray) {
    const element = current._def.type as z.ZodTypeAny;
    const inner = describeField("", element, indent);
    // Strip leading indent and bullet from the element description
    const innerClean = inner.replace(/^\s*-?\s*`?``?/, "").trim();
    return `${indent}- \`${name}\`${suffix}: array of ${innerClean}`;
  }

  if (current instanceof z.ZodObject) {
    const shape = current._def.shape() as Record<string, z.ZodTypeAny>;
    const entries = Object.entries(shape);
    if (entries.length === 0) return `${indent}- \`${name}\`${suffix}: object`;
    const childIndent = indent + "  ";
    const fields = entries.map(([key, val]) => describeField(key, val, childIndent)).join("\n");
    return `${indent}- \`${name}\`${suffix}: object\n${fields}`;
  }

  return `${indent}- \`${name}\`${suffix}: unknown`;
}

function renderShape(shape: ZodRawShape): string {
  const entries = Object.entries(shape);
  if (entries.length === 0) return "  - (no arguments)";
  return entries.map(([key, schema]) => describeField(key, schema)).join("\n");
}

export function renderLlmsFullTxt(tools: ToolInfo[], urls: LlmsUrls): string {
  const lines: string[] = [
    "# lnkify — Full Reference",
    "",
    "This file describes the full MCP tool catalog with input/output schemas.",
    "",
  ];

  for (const tool of tools) {
    lines.push(`## ${tool.name}`);
    lines.push("");
    lines.push(tool.description);
    lines.push("");
    lines.push("Input:");
    lines.push(tool.inputShape ? renderShape(tool.inputShape) : "  - (no arguments)");
    lines.push("");
  }

  lines.push("---");
  lines.push(`Full schema details available at ${urls.docs}/developer/mcp/tools`);

  return lines.join("\n");
}
