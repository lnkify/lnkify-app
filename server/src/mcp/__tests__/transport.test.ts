import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import type { Request, Response } from "express";
import type { IncomingMessage, ServerResponse } from "http";
import type { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import {
  handleMcpPost,
  transportMap,
  sessions,
  removeTransport,
  stopReaping,
} from "../transport";

// ---------------------------------------------------------------------------
// Minimal mocks. handleMcpPost only needs req.headers, req.body, and a Response
// that exposes status().json(). The transport only needs handleRequest().
// ---------------------------------------------------------------------------

interface FakeTransport {
  sessionId: string;
  handleRequestCalls: number;
  handleRequest: (req: IncomingMessage, res: ServerResponse, body?: unknown) => Promise<void>;
}

function makeFakeTransport(sessionId: string): FakeTransport {
  const t: FakeTransport = {
    sessionId,
    handleRequestCalls: 0,
    handleRequest(): Promise<void> {
      t.handleRequestCalls += 1;
      return Promise.resolve();
    },
  };
  return t;
}

interface FakeResponse {
  statusCode: number | null;
  jsonBody: unknown;
  status: (code: number) => FakeResponse;
  json: (body: unknown) => FakeResponse;
}

function makeFakeResponse(): FakeResponse {
  const res: FakeResponse = {
    statusCode: null,
    jsonBody: null,
    status(code: number): FakeResponse {
      res.statusCode = code;
      return res;
    },
    json(body: unknown): FakeResponse {
      res.jsonBody = body;
      return res;
    },
  };
  return res;
}

function makeRequest(
  headers: Record<string, string>,
  body: unknown,
  auth?: { userId: string; apiKeyId: string | null },
): Request {
  const req: Record<string, unknown> = { headers, body };
  if (auth) {
    req.auth = { extra: { userId: auth.userId, apiKeyId: auth.apiKeyId } };
  }
  return req as unknown as Request;
}

// Let the fire-and-forget IIFE inside handleMcpPost settle.
function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

void describe("handleMcpPost", () => {
  const SID = "existing-session-1";

  beforeEach(() => {
    transportMap.clear();
    sessions.clear();
  });

  afterEach(() => {
    transportMap.clear();
    sessions.clear();
  });

  // This is the regression guard: a follow-up (non-initialize) POST carrying a
  // valid mcp-session-id for an already-initialized session must be routed to
  // the existing transport, NOT rejected with a 400 "no valid session id".
  void it("routes an existing-session POST to the transport instead of returning 400", async () => {
    const fake = makeFakeTransport(SID);
    transportMap.set(SID, fake as unknown as StreamableHTTPServerTransport);
    sessions.set(SID, {
      transport: fake as unknown as StreamableHTTPServerTransport,
      userId: "user-1",
      apiKeyId: null,
      lastActivity: 0,
    });

    const req = makeRequest(
      { "mcp-session-id": SID },
      { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
      { userId: "user-1", apiKeyId: null },
    );
    const res = makeFakeResponse();

    handleMcpPost(req, res as unknown as Response);
    await flush();

    assert.equal(res.statusCode, null, "must not write any error status for a valid existing session");
    assert.equal(fake.handleRequestCalls, 1, "the existing transport must handle the request");
  });

  void it("rejects a request whose identity does not own the session (401, no hijack)", async () => {
    const fake = makeFakeTransport(SID);
    transportMap.set(SID, fake as unknown as StreamableHTTPServerTransport);
    sessions.set(SID, {
      transport: fake as unknown as StreamableHTTPServerTransport,
      userId: "user-1",
      apiKeyId: null,
      lastActivity: 0,
    });

    // A different, validly-authenticated caller presents user-1's session id.
    const req = makeRequest(
      { "mcp-session-id": SID },
      { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
      { userId: "attacker-2", apiKeyId: null },
    );
    const res = makeFakeResponse();

    handleMcpPost(req, res as unknown as Response);
    await flush();

    assert.equal(res.statusCode, 401, "a mismatched identity must be rejected");
    assert.equal(fake.handleRequestCalls, 0, "the victim's transport must not handle the request");
  });

  void it("updates lastActivity on the existing-session path", async () => {
    const fake = makeFakeTransport(SID);
    transportMap.set(SID, fake as unknown as StreamableHTTPServerTransport);
    sessions.set(SID, {
      transport: fake as unknown as StreamableHTTPServerTransport,
      userId: "user-1",
      apiKeyId: null,
      lastActivity: 0,
    });

    const req = makeRequest(
      { "mcp-session-id": SID },
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: {} },
      { userId: "user-1", apiKeyId: null },
    );
    handleMcpPost(req, makeFakeResponse() as unknown as Response);
    await flush();

    const session = sessions.get(SID);
    assert.ok(session && session.lastActivity > 0, "lastActivity should have been refreshed");
  });

  void it("rejects a non-initialize POST with no session id (400)", async () => {
    const req = makeRequest(
      {},
      { jsonrpc: "2.0", id: 3, method: "tools/list", params: {} },
    );
    const res = makeFakeResponse();

    handleMcpPost(req, res as unknown as Response);
    await flush();

    assert.equal(res.statusCode, 400, "no session id + non-initialize must be a 400");
  });

  void it("rejects a POST carrying an unknown session id (400)", async () => {
    const req = makeRequest(
      { "mcp-session-id": "does-not-exist" },
      { jsonrpc: "2.0", id: 4, method: "tools/list", params: {} },
    );
    const res = makeFakeResponse();

    handleMcpPost(req, res as unknown as Response);
    await flush();

    assert.equal(res.statusCode, 400, "an unknown session id must be a 400");
  });

  void it("removeTransport clears both maps", () => {
    const fake = makeFakeTransport(SID);
    transportMap.set(SID, fake as unknown as StreamableHTTPServerTransport);
    sessions.set(SID, {
      transport: fake as unknown as StreamableHTTPServerTransport,
      userId: "user-1",
      apiKeyId: null,
      lastActivity: 0,
    });
    removeTransport(SID);
    assert.equal(transportMap.has(SID), false);
    assert.equal(sessions.has(SID), false);
  });
});

// The module starts a setInterval reaper; stop it so the test process exits.
process.on("exit", () => stopReaping());
