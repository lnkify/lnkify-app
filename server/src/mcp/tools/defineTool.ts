import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RequestHandlerExtra } from "@modelcontextprotocol/sdk/shared/protocol.js";
import type {
  ServerRequest,
  ServerNotification,
  CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { ZodRawShape } from "zod";
import { getCurrentSessionId, updateSessionActivity } from "../transport";
import { logger } from "../../utils/logger";

export type McpExtra = RequestHandlerExtra<ServerRequest, ServerNotification>;

export type ToolHandler<Shape extends ZodRawShape> = (
  args: z.infer<z.ZodObject<Shape>>,
  extra: McpExtra,
) => CallToolResult | Promise<CallToolResult>;

/**
 * A non-generic view of `server.tool(name, description, shape, cb)`.
 *
 * The SDK's `tool<Args extends ZodRawShapeCompat>` overload computes a deep mapped
 * type (`ShapeOutput<Args>`) over a `zod/v3 | zod/v4` compat union. With zod@3.25
 * that instantiation overflows TypeScript's recursion budget (TS2589) for shapes
 * with realistic fields (e.g. `z.string().url().optional()`).
 *
 * `defineTool` sidesteps this: it registers through this precisely-typed,
 * NON-generic signature (so the SDK's deep generic is never instantiated) while
 * still giving each handler fully-typed `args` inferred from its own shape — and
 * the SDK still validates inputs from the real shape and advertises a correct
 * input schema in `tools/list`. No `any`, no suppression comments.
 */
type RegisterTool = (
  name: string,
  description: string,
  shape: ZodRawShape,
  cb: (
    args: Record<string, unknown>,
    extra: McpExtra,
  ) => CallToolResult | Promise<CallToolResult>,
) => unknown;

// Explicit per-tool scope (resource:action). Operators can restrict the MCP
// server via MCP_SCOPES — e.g. a read-only deployment with
// ["links:read","domains:read","webhooks:read","bio:read","account:read"], or
// a resource wildcard like "links:*". An explicit table (rather than deriving
// from the tool name) avoids mis-scoping tools whose names don't contain their
// resource keyword (e.g. get_qr_code, get_hit_stats).
const TOOL_SCOPES: Record<string, string> = {
  whoami: "account:read",
  list_lnkifies: "links:read",
  get_lnkify: "links:read",
  get_hit_stats: "links:read",
  get_qr_code: "links:read",
  create_lnkify: "links:write",
  update_lnkifies: "links:write",
  delete_lnkifies: "links:write",
  list_domains: "domains:read",
  add_domain: "domains:write",
  verify_domain: "domains:write",
  delete_domain: "domains:write",
  list_webhooks: "webhooks:read",
  create_webhook: "webhooks:write",
  delete_webhook: "webhooks:write",
  list_bio_pages: "bio:read",
  create_bio_page: "bio:write",
  add_bio_link: "bio:write",
  get_subscription: "account:read",
  get_usage: "account:read",
};

// Fail closed: a tool with no declared scope requires "*" (admin), so a new
// tool can't be silently exposed under a restricted MCP_SCOPES deployment.
export function toolScope(name: string): string {
  return TOOL_SCOPES[name] ?? "*";
}

// Exported for testing. `granted` is the caller's scope list; `required` is the
// tool's scope. "*" in granted satisfies anything; a "resource:*" grant
// satisfies any action on that resource.
export function scopeSatisfied(granted: string[], required: string): boolean {
  if (granted.includes("*")) return true;
  if (required === "*") return false; // only an explicit "*" grant satisfies "*"
  if (granted.includes(required)) return true;
  const resource = required.split(":")[0];
  return granted.includes(`${resource}:*`);
}

function hasScope(extra: McpExtra, required: string): boolean {
  return scopeSatisfied(extra.authInfo?.scopes ?? [], required);
}

export function defineTool<Shape extends ZodRawShape>(
  server: McpServer,
  name: string,
  description: string,
  shape: Shape,
  handler: ToolHandler<Shape>,
): void {
  const required = toolScope(name);
  const register = server.tool.bind(server) as RegisterTool;
  register(name, description, shape, async (args, extra) => {
    const sid = getCurrentSessionId();
    if (sid) updateSessionActivity(sid);
    if (!hasScope(extra, required)) {
      logger.warn({ tool: name, required }, "tool call denied: missing scope");
      throw new Error(`This API key is not permitted to call ${name} (requires scope ${required})`);
    }
    const start = Date.now();
    logger.info({ tool: name }, "tool call started");
    try {
      const result = await handler(args as z.infer<z.ZodObject<Shape>>, extra);
      logger.info({ tool: name, duration: Date.now() - start }, "tool call completed");
      return result;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown error";
      logger.error({ tool: name, err: message, duration: Date.now() - start }, "tool call failed");
      throw err;
    }
  });
}
