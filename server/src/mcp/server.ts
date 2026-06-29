import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import type { RateLimitStore } from "../utils/rateLimit/store";
import type { RequestHandlerExtra } from "@modelcontextprotocol/sdk/shared/protocol.js";
import type { ServerRequest, ServerNotification } from "@modelcontextprotocol/sdk/types.js";
import { MemoryAdapter, type StorageAdapter } from "@reaatech/idempotency-middleware";
import { registerLnkifyTools } from "./tools/lnkify";
import { defineTool } from "./tools/defineTool";
import { registerToolInfo } from "./llms";
import { WhoamiShape } from "./schemas";

function getUserId(extra: RequestHandlerExtra<ServerRequest, ServerNotification>): string {
  const userId = extra.authInfo?.extra?.userId;
  if (typeof userId !== "string") throw new Error("Not authenticated");
  return userId;
}

export function buildMcpServer(
  prisma: PrismaClient,
  rateLimitStore: RateLimitStore,
  idempotencyAdapter: StorageAdapter = new MemoryAdapter(),
): McpServer {
  // NOTE: the llms.txt tool registry is populated idempotently (registerToolInfo
  // dedupes by name), so building a fresh server per MCP session does NOT clear or
  // duplicate the global registry. index.ts captures getRegisteredTools() once at
  // startup for /llms.txt.

  const server = new McpServer({
    name: "lnkify MCP Server",
    version: "1.0.0",
  });

  defineTool(server, "whoami", "Returns the authenticated user's identity.", WhoamiShape, (_args, extra) => {
    const userId = getUserId(extra);
    return { content: [{ type: "text" as const, text: JSON.stringify({ userId }) }] };
  });
  registerToolInfo({ name: "whoami", description: "Returns the authenticated user's identity.", inputShape: WhoamiShape });

  registerLnkifyTools(server, prisma, rateLimitStore, idempotencyAdapter);

  server.resource("lnkify-list", "lnkify://list", {}, async (_uri, extra) => {
    const userId = getUserId(extra);
    // Bounded read: large accounts (Pro allows thousands of links) must not
    // serialize an unbounded list into a single MCP resource payload.
    const links = await prisma.lnkify.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return { contents: [{ uri: "lnkify://list", mimeType: "application/json", text: JSON.stringify(links) }] };
  });

  server.resource(
    "lnkify-detail",
    new ResourceTemplate("lnkify://{id}", { list: undefined }),
    {},
    async (uri, variables, extra) => {
      const userId = getUserId(extra);
      const rawId = variables.id;
      const id: string = typeof rawId === "string" ? rawId : Array.isArray(rawId) ? (rawId[0] ?? "") : "";
      const lnkify = await prisma.lnkify.findUnique({ where: { id } });
      if (!lnkify || lnkify.userId !== userId) {
        return { contents: [{ uri: uri.href, text: JSON.stringify({ error: "Not found" }) }] };
      }
      const hits = await prisma.hits.findMany({ where: { lnkifyId: id }, take: 1000, orderBy: { createdAt: "desc" } });
      const byCountry = await prisma.hits.groupBy({
        by: ["locationCountryCode", "locationCountryName"],
        _count: { id: true },
        where: { lnkifyId: id },
      });
      return {
        contents: [{
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify({
            ...lnkify,
            hits,
            byCountry: byCountry.map((item) => ({
              country: { code: item.locationCountryCode, name: item.locationCountryName },
              count: typeof item._count === "object" && item._count !== null && "id" in item._count ? (item._count as Record<string, unknown>).id : 0,
            })),
          }),
        }],
      };
    },
  );

  return server;
}
