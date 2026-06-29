import { describe, it, beforeEach } from "node:test";
import assert from "node:assert";
import jwt from "jsonwebtoken";
import type { PrismaClient } from "@prisma/client";

// Auth env must be set before importing modules that read env at load.
process.env.JWT_SECRET = "test-secret000000000000000000000";
process.env.APIKEY_PEPPER = "test-pepper000000000000000000000";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";

import { getMcpAuthInfo } from "../auth";
import { hashApiKey } from "../../utils/apiKey";
import { buildMcpServer } from "../server";

import {
  CreateLnkifyInput,
  GetLnkifyInput,
} from "../schemas";

import { renderLlmsTxt, renderLlmsFullTxt, getRegisteredTools, registerToolInfo, clearToolRegistry } from "../llms";
import type { RateLimitStore } from "../../utils/rateLimit/store";

// ---------------------------------------------------------------------------
// Stubs
// ---------------------------------------------------------------------------

interface StubApiKey {
  id: string;
  userId: string;
  revokedAt: Date | null;
  expiresAt: Date | null;
}

function createFakePrismaAuth(storedKey: { current: StubApiKey | null }, expectedHash: { current: string | null }) {
  return {
    apiKey: {
      findUnique: (args: { where: { hashedKey: string } }): StubApiKey | null => {
        if (args.where.hashedKey === expectedHash.current) {
          return storedKey.current;
        }
        return null;
      },
      update: () => Promise.resolve({ id: "", userId: "", revokedAt: null, expiresAt: null }),
    },
    // JWT auth verifies the user exists and tokenVersion matches.
    user: {
      findUnique: (): { tokenVersion: number } => ({ tokenVersion: 0 }),
    },
  } as unknown as PrismaClient;
}

function mockRequest(headers: Record<string, string>): { get: (name: string) => string | undefined } {
  return {
    get: (name: string): string | undefined => headers[name.toLowerCase()],
  };
}

interface StubLnkify {
  id: string;
  lnkify: string;
  target: string;
  userId: string;
  enableTracking: boolean;
  hitCount: number;
  createdAt: Date;
  updatedAt: Date;
}

function createFakePrismaTools(lnkifies: StubLnkify[]) {
  let createCount = 0;
  return {
    lnkify: {
      findUnique: (args: { where: { id: string } }): Promise<StubLnkify | null> => {
        return Promise.resolve(lnkifies.find((l) => l.id === args.where.id) ?? null);
      },
      findMany: (args: { where: { userId: string } }): Promise<StubLnkify[]> => {
        return Promise.resolve(lnkifies.filter((l) => l.userId === args.where.userId));
      },
      create: (args: { data: { target: string; lnkify: string; userId: string; enableTracking: boolean } }): Promise<StubLnkify> => {
        createCount += 1;
        const lnkify: StubLnkify = {
          id: `new-id-${createCount}`,
          lnkify: args.data.lnkify,
          target: args.data.target,
          userId: args.data.userId,
          enableTracking: args.data.enableTracking,
          hitCount: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        lnkifies.push(lnkify);
        return Promise.resolve(lnkify);
      },
      count: (args: { where: { lnkify: string } }): Promise<number> => {
        return Promise.resolve(lnkifies.some((l) => l.lnkify === args.where.lnkify) ? 1 : 0);
      },
      updateMany: () => Promise.resolve({ count: 1 }),
      deleteMany: () => Promise.resolve({ count: 1 }),
      groupBy: () => Promise.resolve([] as unknown[]),
    },
    hits: {
      findMany: () => Promise.resolve([]),
      groupBy: () => Promise.resolve([] as unknown[]),
    },
  } as unknown as PrismaClient;
}

const noopRateLimitStore = {} as unknown as RateLimitStore;

// ---------------------------------------------------------------------------
// In-process MCP harness: a real Client talking to a real McpServer over the
// SDK's linked in-memory transport pair. AuthInfo is injected by wrapping the
// server transport's onmessage (set by server.connect) so every request the
// server processes carries `extra.authInfo` — exactly as StreamableHTTP would.
// ---------------------------------------------------------------------------

function makeAuthInfo(userId: string, apiKeyId: string | null): AuthInfo {
  return {
    token: "",
    clientId: userId,
    scopes: ["*"],
    extra: { userId, apiKeyId },
  };
}

async function connectClient(server: McpServer, authInfo: AuthInfo): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);

  // Inject authInfo per request, the way StreamableHTTPServerTransport does from req.auth.
  const innerOnMessage = serverTransport.onmessage;
  serverTransport.onmessage = (message: JSONRPCMessage, extra?: { authInfo?: AuthInfo }): void => {
    innerOnMessage?.(message, { ...extra, authInfo });
  };

  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(clientTransport);
  return client;
}

function isErr(result: unknown): boolean {
  return !!result && typeof result === "object" && "isError" in result && result.isError === true;
}

function textOf(result: unknown): string {
  if (!result || typeof result !== "object" || !("content" in result)) return "";
  const content = result.content;
  if (!Array.isArray(content)) return "";
  const first: unknown = content[0];
  if (first && typeof first === "object" && "text" in first) {
    const text = first.text;
    return typeof text === "string" ? text : "";
  }
  return "";
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

void describe("Integration", () => {
  // -------------------------------------------------------------------------
  // Auth (resolveUserId adapter)
  // -------------------------------------------------------------------------
  void describe("Auth", () => {
    const storedKey: { current: StubApiKey | null } = { current: null };
    const expectedHash: { current: string | null } = { current: null };
    let prisma: PrismaClient;

    beforeEach(() => {
      storedKey.current = null;
      expectedHash.current = null;
      prisma = createFakePrismaAuth(storedKey, expectedHash);
    });

    void it("rejects request without credentials (401)", async () => {
      const result = await getMcpAuthInfo(mockRequest({}), prisma);
      assert.equal(result, null);
    });

    void it("API key resolves userId and apiKeyId", async () => {
      const userId = "user-integration-1";
      const secret = "lf_live_integrationtestkey12345678";
      storedKey.current = { id: "apikey-integration-1", userId, revokedAt: null, expiresAt: null };
      expectedHash.current = hashApiKey(secret);

      const result = await getMcpAuthInfo(mockRequest({ "x-api-key": secret }), prisma);
      assert.equal(result?.userId, userId);
      assert.equal(result?.apiKeyId, "apikey-integration-1");
    });

    void it("rejects revoked API key", async () => {
      const userId = "user-integration-revoked";
      const secret = "lf_live_revokedintegrationkey12345";
      storedKey.current = { id: "apikey-revoked", userId, revokedAt: new Date(), expiresAt: null };
      expectedHash.current = hashApiKey(secret);

      const result = await getMcpAuthInfo(mockRequest({ "x-api-key": secret }), prisma);
      assert.equal(result, null);
    });

    void it("JWT resolves userId", async () => {
      const userId = "user-integration-jwt";
      const token = jwt.sign({ userId }, process.env.JWT_SECRET!, { algorithm: "HS256" });
      const result = await getMcpAuthInfo(mockRequest({ "authorization": `Bearer ${token}` }), prisma);
      assert.equal(result?.userId, userId);
      assert.equal(result?.apiKeyId, null);
    });

    void it("returns null for malformed JWT", async () => {
      const result = await getMcpAuthInfo(mockRequest({ "authorization": "Bearer not.valid.token" }), prisma);
      assert.equal(result, null);
    });
  });

  // -------------------------------------------------------------------------
  // End-to-end round-trip through a real Client + McpServer (guards BUG A/B/C)
  // -------------------------------------------------------------------------
  void describe("E2E: tools over the SDK transport", () => {
    function buildServer(lnkifies: StubLnkify[]): McpServer {
      const prisma = createFakePrismaTools(lnkifies);
      return buildMcpServer(prisma, noopRateLimitStore);
    }

    void it("tools/list advertises tools WITH non-empty input schemas (BUG A guard)", async () => {
      const server = buildServer([]);
      const client = await connectClient(server, makeAuthInfo("user-list", null));

      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name);
      for (const expected of ["whoami", "list_lnkifies", "get_lnkify", "create_lnkify", "update_lnkifies", "delete_lnkifies", "get_hit_stats"]) {
        assert.ok(names.includes(expected), `tools/list should include ${expected}`);
      }

      const createTool = tools.find((t) => t.name === "create_lnkify");
      assert.ok(createTool, "create_lnkify should be listed");
      const props = createTool.inputSchema.properties;
      assert.ok(props && typeof props === "object", "create_lnkify must advertise input properties");
      assert.ok("target" in props, "create_lnkify input schema must include 'target'");

      const getTool = tools.find((t) => t.name === "get_lnkify");
      assert.ok(getTool?.inputSchema.properties && "id" in getTool.inputSchema.properties, "get_lnkify must advertise 'id'");

      await client.close();
    });

    void it("whoami returns the resolved userId from authInfo", async () => {
      const server = buildServer([]);
      const client = await connectClient(server, makeAuthInfo("user-whoami-42", null));

      const result = await client.callTool({ name: "whoami", arguments: {} });
      const parsed = JSON.parse(textOf(result)) as { userId: string };
      assert.equal(parsed.userId, "user-whoami-42");

      await client.close();
    });

    void it("create_lnkify with real args reaches the handler and creates a row (BUG A guard)", async () => {
      const lnkifies: StubLnkify[] = [];
      const server = buildServer(lnkifies);
      const client = await connectClient(server, makeAuthInfo("owner-create", null));

      const result = await client.callTool({
        name: "create_lnkify",
        arguments: { target: "https://example.com/landing", slug: "my-slug" },
      });
      assert.equal(isErr(result), false);

      const parsed = JSON.parse(textOf(result)) as { target: string; lnkify: string; userId: string };
      assert.equal(parsed.target, "https://example.com/landing");
      assert.equal(parsed.lnkify, "my-slug");
      assert.equal(parsed.userId, "owner-create");
      assert.equal(lnkifies.length, 1, "a row should have been created");

      await client.close();
    });

    void it("get_lnkify isolates ownership (non-owned id leaks no data)", async () => {
      const lnkifies: StubLnkify[] = [
        { id: "lnkify-b", lnkify: "slug-b", target: "https://b.com", userId: "owner-b", enableTracking: true, hitCount: 7, createdAt: new Date(), updatedAt: new Date() },
      ];
      const server = buildServer(lnkifies);
      const client = await connectClient(server, makeAuthInfo("attacker-a", null));

      const result = await client.callTool({ name: "get_lnkify", arguments: { id: "lnkify-b" } });
      assert.equal(isErr(result), true, "cross-user access must be an error");
      const text = textOf(result);
      assert.ok(!text.includes("https://b.com"), "must not leak the owner's target");

      await client.close();
    });

    void it("get_hit_stats isolates ownership (non-owned id leaks no data)", async () => {
      const lnkifies: StubLnkify[] = [
        { id: "lnkify-b", lnkify: "slug-b", target: "https://b.com", userId: "owner-b", enableTracking: true, hitCount: 7, createdAt: new Date(), updatedAt: new Date() },
      ];
      const server = buildServer(lnkifies);
      const client = await connectClient(server, makeAuthInfo("attacker-a", null));

      const result = await client.callTool({ name: "get_hit_stats", arguments: { id: "lnkify-b" } });
      assert.equal(isErr(result), true);
      assert.ok(!textOf(result).includes("\"hitCount\":7"), "must not leak hit data");

      await client.close();
    });

    void it("invalid args produce a structured error, not a crash", async () => {
      const server = buildServer([]);
      const client = await connectClient(server, makeAuthInfo("user-invalid", null));

      // Missing required `target` and `slug` is the wrong type → SDK InvalidParams.
      let sawError = false;
      try {
        const result = await client.callTool({ name: "create_lnkify", arguments: { slug: 123 } });
        if (isErr(result)) sawError = true;
      } catch {
        sawError = true;
      }
      assert.ok(sawError, "invalid args must surface as an error, never an unhandled crash");

      await client.close();
    });

    void it("mutating replay with the same _meta.idempotencyKey executes once and returns the cached result (BUG C guard)", async () => {
      const lnkifies: StubLnkify[] = [];
      const server = buildServer(lnkifies);
      const client = await connectClient(server, makeAuthInfo("owner-idem", null));

      const call = () => client.callTool({
        name: "create_lnkify",
        arguments: { target: "https://idem.example.com", slug: "idem-slug" },
        _meta: { idempotencyKey: "idem-key-e2e-1" },
      });

      const first = await call();
      const second = await call();

      const a = JSON.parse(textOf(first)) as { id: string };
      const b = JSON.parse(textOf(second)) as { id: string };
      assert.equal(a.id, b.id, "replay must return the cached result");
      assert.equal(lnkifies.length, 1, "the handler must execute only once for a repeated idempotency key");

      await client.close();
    });

    void it("two concurrent sessions do not clobber each other (BUG B guard)", async () => {
      // Each session gets its OWN server (mirrors the per-session factory). If a
      // single shared server/transport were reused, the second connect would
      // overwrite the first and one of these would fail.
      const serverA = buildServer([]);
      const serverB = buildServer([]);
      const clientA = await connectClient(serverA, makeAuthInfo("user-a", null));
      const clientB = await connectClient(serverB, makeAuthInfo("user-b", null));

      const [ra, rb] = await Promise.all([
        clientA.callTool({ name: "whoami", arguments: {} }),
        clientB.callTool({ name: "whoami", arguments: {} }),
      ]);
      assert.equal((JSON.parse(textOf(ra)) as { userId: string }).userId, "user-a");
      assert.equal((JSON.parse(textOf(rb)) as { userId: string }).userId, "user-b");

      await clientA.close();
      await clientB.close();
    });
  });

  // -------------------------------------------------------------------------
  // Schema source-of-truth still parses correctly (derived from raw shapes)
  // -------------------------------------------------------------------------
  void describe("Schemas", () => {
    void it("CreateLnkifyInput rejects bad input and accepts good input", () => {
      assert.throws(() => CreateLnkifyInput.parse({ target: "" }));
      assert.throws(() => CreateLnkifyInput.parse({}));
      const ok = CreateLnkifyInput.parse({ target: "https://example.com", slug: "s" });
      assert.equal(ok.slug, "s");
    });

    void it("GetLnkifyInput requires a string id", () => {
      assert.throws(() => GetLnkifyInput.parse({}));
      assert.throws(() => GetLnkifyInput.parse({ id: 42 }));
    });
  });

  // -------------------------------------------------------------------------
  // llms.txt / llms-full.txt rendering (registry-driven)
  // -------------------------------------------------------------------------
  void describe("llms.txt rendering", () => {
    const testUrls = {
      mcp: "https://mcp.lnkify.io/",
      graphql: "https://lnkify.io/graphql",
      app: "https://app.lnkify.io",
      docs: "https://docs.lnkify.io",
      base: "https://lnkify.io",
    };

    void it("renders the registry tool names and endpoint info", () => {
      // The registry is populated when buildMcpServer runs above; ensure at least one build happened.
      buildMcpServer(createFakePrismaTools([]), noopRateLimitStore);
      const tools = getRegisteredTools();
      const output = renderLlmsTxt(tools, testUrls);
      assert.ok(output.includes("# lnkify"));
      assert.ok(output.includes("mcp.lnkify.io"));
      assert.ok(output.includes("create_lnkify"));
    });

    void it("llms-full.txt includes input field schemas", () => {
      buildMcpServer(createFakePrismaTools([]), noopRateLimitStore);
      const output = renderLlmsFullTxt(getRegisteredTools(), testUrls);
      assert.ok(output.includes("## create_lnkify"));
      assert.ok(output.includes("target"), "should render the create_lnkify 'target' field");
      assert.ok(output.includes("Input:"));
    });

    void it("registry dedupes by name (idempotent registration)", () => {
      clearToolRegistry();
      registerToolInfo({ name: "dup_tool", description: "first" });
      registerToolInfo({ name: "dup_tool", description: "second" });
      assert.equal(getRegisteredTools().filter((t) => t.name === "dup_tool").length, 1);
      clearToolRegistry();
    });
  });
});
