import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { randomUUID } from "crypto";
import { AsyncLocalStorage } from "async_hooks";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import type { IncomingMessage, ServerResponse } from "http";
import type { Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { env } from "../utils/env";
import { logger } from "../utils/logger";
import type { RedisSessionStore } from "./redisSessionStore";
import { RESERVE_GLOBAL_FULL, RESERVE_IDENTITY_FULL } from "./redisSessionStore";
import { entitlementsOf } from "../billing/quota";

export interface SessionInfo {
  transport: StreamableHTTPServerTransport;
  userId: string;
  apiKeyId: string | null;
  lastActivity: number;
}

export const transportMap = new Map<string, StreamableHTTPServerTransport>();
export const sessions = new Map<string, SessionInfo>();

// Local (no-Redis) reservations for sessions that have passed the cap check but
// not yet finished initializing. Counted alongside `sessions` so two concurrent
// initialize requests can't both pass the cap check before either becomes live
// (the TOCTOU the Redis Lua reserve closes for the multi-replica path). Keyed by
// sessionId → userId; cleared when the session goes live or the request settles.
const pendingReservations = new Map<string, { identity: string; timestamp: number }>();

const sessionContext = new AsyncLocalStorage<string>();

// Optional cross-replica session presence/cap store. When set (REDIS_URL
// configured), session caps and reaping counts are coordinated through Redis so
// they hold across replicas. The live transport objects themselves stay in this
// process — they cannot be serialized — so multi-replica MCP still requires
// sticky routing; Redis only makes the *caps* global.
let sessionStore: RedisSessionStore | null = null;

export function setSessionStore(store: RedisSessionStore | null): void {
  sessionStore = store;
}

let _prisma: PrismaClient | null = null;

export function setTransportPrisma(prisma: PrismaClient): void {
  _prisma = prisma;
}

// Refresh a live session's expiry in the cross-replica sorted sets so an active
// session isn't pruned out of the global/per-identity count while in use. The
// initial slot was already added atomically by sessionStore.reserve().
function trackSessionPresence(userId: string, sessionId: string): void {
  if (!sessionStore) return;
  sessionStore
    .refresh(userId, sessionId, env.MCP_SESSION_TTL_MS)
    .catch((err: unknown) => logger.warn({ err }, "mcp redis session refresh failed"));
}

function untrackSessionPresence(userId: string, sessionId: string): void {
  if (!sessionStore) return;
  sessionStore
    .remove(userId, sessionId)
    .catch((err: unknown) => logger.warn({ err }, "mcp redis session remove failed"));
}

// Single removal path: drop the Redis presence key (if any), then the local maps.
function removeSession(sessionId: string): void {
  const entry = sessions.get(sessionId);
  if (entry) untrackSessionPresence(entry.userId, sessionId);
  transportMap.delete(sessionId);
  sessions.delete(sessionId);
}

export function getCurrentSessionId(): string | undefined {
  return sessionContext.getStore();
}

export function updateSessionActivity(sessionId: string): void {
  const session = sessions.get(sessionId);
  if (session) {
    session.lastActivity = Date.now();
    // Refresh the Redis TTL so an active session doesn't expire from the
    // cross-replica count while it's still in use.
    trackSessionPresence(session.userId, sessionId);
  }
}

export type McpServerFactory = () => McpServer;

let serverFactory: McpServerFactory | null = null;

export function setMcpServerFactory(factory: McpServerFactory): void {
  serverFactory = factory;
}

export function getTransport(sessionId: string): StreamableHTTPServerTransport | undefined {
  return transportMap.get(sessionId);
}

export function removeTransport(sessionId: string): void {
  removeSession(sessionId);
}

// Echo the request's JSON-RPC id when present so clients can correlate errors
// with their requests (per the JSON-RPC 2.0 spec); null when unknown.
function jsonRpcId(body: unknown): string | number | null {
  if (body && typeof body === "object" && "id" in body) {
    const id = (body as { id?: unknown }).id;
    if (typeof id === "string" || typeof id === "number") return id;
  }
  return null;
}

function internalError(res: Response, id: string | number | null = null): void {
  if (!res.headersSent) {
    res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id });
  }
}

function badRequest(res: Response, message: string, id: string | number | null = null): void {
  res.status(400).json({ jsonrpc: "2.0", error: { code: -32000, message }, id });
}

function unauthorized(res: Response): void {
  res.status(401).json({ jsonrpc: "2.0", error: { code: -32001, message: "Session does not belong to the authenticated identity." }, id: null });
}

// Defense-in-depth against session hijacking: a session is owned by the userId
// (and apiKeyId) that created it. Every subsequent request must be authenticated
// (mcpAuth runs first, which also rejects revoked credentials) AND its identity
// must match the session owner — otherwise a leaked Mcp-Session-Id lets one
// valid caller drive another account's session. Returns false on mismatch.
function sessionOwnerMatches(req: Request, sessionId: string): boolean {
  const session = sessions.get(sessionId);
  if (!session) return true; // no local session to compare (handled elsewhere)
  const extra = req.auth?.extra as { userId?: unknown; apiKeyId?: unknown } | undefined;
  if (extra?.userId !== session.userId) return false;
  // If the session was created by an API key, require the same key. JWT-created
  // sessions (apiKeyId null) only need the userId to match.
  if (session.apiKeyId !== null && extra?.apiKeyId !== session.apiKeyId) return false;
  return true;
}

function countSessionsForIdentity(userId: string): number {
  let count = 0;
  for (const session of sessions.values()) {
    if (session.userId === userId) count++;
  }
  for (const reservation of pendingReservations.values()) {
    if (reservation.identity === userId) count++;
  }
  return count;
}

// Enforce MCP access entitlement + session caps for a not-yet-live session whose
// id has already been generated. For the Redis path this ATOMICALLY reserves the
// slot (prune-expired + cap-check + add in one Lua script — see RESERVE_LUA), so
// there is no count-then-create TOCTOU and no counter drift. The local path
// mirrors that: it records a synchronous pending reservation so two concurrent
// initialize requests can't both pass the cap before either goes live.
// Returns an error message to reject with, or null on success.
async function reserveSessionSlot(userId: string, sessionId: string): Promise<string | null> {
  if (env.BILLING_ENFORCE && _prisma) {
    // No subscription row ⇒ Free entitlements (mcpAccess: false), not a bypass.
    const sub = await _prisma.subscription.findUnique({ where: { userId } });
    if (!entitlementsOf(sub).mcpAccess) {
      return `MCP access requires a paid plan (Starter or Pro). Upgrade at ${env.APP_URL}/dash/billing`;
    }
  }

  const globalCap = env.MCP_MAX_SESSIONS;
  const perIdentityCap = env.MCP_MAX_SESSIONS_PER_IDENTITY;
  const globalMsg = "Too many active MCP sessions. Please close existing sessions and try again.";
  const identityMsg = `Too many active MCP sessions for your identity (max ${perIdentityCap}). Please close existing sessions and try again.`;

  if (sessionStore) {
    const code = await sessionStore.reserve(userId, sessionId, env.MCP_SESSION_TTL_MS, globalCap, perIdentityCap);
    if (code === RESERVE_GLOBAL_FULL) return globalMsg;
    if (code === RESERVE_IDENTITY_FULL) return identityMsg;
    return null;
  }

  if (sessions.size + pendingReservations.size >= globalCap) return globalMsg;
  if (countSessionsForIdentity(userId) >= perIdentityCap) return identityMsg;
  pendingReservations.set(sessionId, { identity: userId, timestamp: Date.now() });
  return null;
}

async function createSessionTransport(req: Request, res: Response): Promise<StreamableHTTPServerTransport | null> {
  if (!serverFactory) throw new Error("MCP server factory not configured");

  const authExtra = req.auth?.extra as { userId?: unknown; apiKeyId?: unknown } | undefined;
  const userId: unknown = authExtra?.userId;
  const apiKeyId: string | null = typeof authExtra?.apiKeyId === "string" ? authExtra.apiKeyId : null;

  if (typeof userId !== "string") {
    badRequest(res, "Authentication required for MCP sessions.");
    return null;
  }

  // Generate the session id up front so the cap reservation and the transport
  // share the same id, letting the Redis reservation be atomic with the check.
  const newSessionId = randomUUID();
  const capError = await reserveSessionSlot(userId, newSessionId);
  if (capError) {
    badRequest(res, capError);
    return null;
  }

  // The slot is reserved before the transport initializes. If the client aborts
  // before `initialize` completes, onsessioninitialized never fires and onclose
  // has no session id to clean up, so the reserved slot would leak until its TTL
  // and a connect-without-initialize loop could exhaust the caps. Release it once
  // this request settles unless the session actually went live (in which case its
  // own onclose owns cleanup). Idempotent with the connect-failure path below.
  res.on("close", () => {
    if (sessions.has(newSessionId)) return;
    pendingReservations.delete(newSessionId);
    if (sessionStore) {
      sessionStore.remove(userId, newSessionId).catch(() => { /* best effort */ });
    }
  });

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => newSessionId,
    onsessioninitialized: (sid: string) => {
      // Promote the pending reservation to a live session (one counts, not both).
      pendingReservations.delete(sid);
      transportMap.set(sid, transport);
      sessions.set(sid, {
        transport,
        userId,
        apiKeyId,
        lastActivity: Date.now(),
      });
      // Slot already reserved above; refresh keeps the expiry score current.
      trackSessionPresence(userId, sid);
    },
  });

  transport.onclose = (): void => {
    const sid = transport.sessionId;
    if (sid) removeSession(sid);
  };

  try {
    const server = serverFactory();
    await server.connect(transport as Transport);
  } catch (err) {
    // Wiring failed before the session went live: release the reserved slot so
    // it doesn't count against the caps until TTL expiry.
    pendingReservations.delete(newSessionId);
    if (sessionStore) {
      sessionStore.remove(userId, newSessionId).catch(() => { /* best effort */ });
    }
    throw err;
  }
  return transport;
}

export function handleMcpPost(req: Request, res: Response): void {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;

  const reqMessage = req as IncomingMessage & { auth?: AuthInfo };
  const resMessage = res as unknown as ServerResponse;
  const body: unknown = req.body;

  void (async (): Promise<void> => {
    try {
      let transport: StreamableHTTPServerTransport | undefined;
      if (sessionId) {
        if (!sessionOwnerMatches(req, sessionId)) {
          unauthorized(res);
          return;
        }
        transport = transportMap.get(sessionId);
        if (transport) updateSessionActivity(sessionId);
      }
      if (!transport) {
        if (!sessionId && isInitializeRequest(body)) {
          const created = await createSessionTransport(req, res);
          if (!created) return;
          transport = created;
        } else {
          badRequest(res, "Bad Request: no valid session id, and not an initialize request.", jsonRpcId(body));
          return;
        }
      }
      const resolvedTransport = transport;
      // A resolved transport without a session id should be impossible: an
      // initialize request assigns one via onsessioninitialized, and existing
      // transports are keyed by their id in transportMap. Treat a missing id as
      // an internal fault rather than running the request under an empty-string
      // session context (which would silently misattribute getCurrentSessionId).
      const resolvedSessionId = resolvedTransport.sessionId;
      if (!resolvedSessionId) {
        internalError(res, jsonRpcId(body));
        return;
      }
      void sessionContext.run(resolvedSessionId, async () => {
        await resolvedTransport.handleRequest(reqMessage, resMessage, body);
      }).catch(() => {
        internalError(res, jsonRpcId(body));
      });
    } catch {
      internalError(res, jsonRpcId(body));
    }
  })();
}

export function handleMcpGet(req: Request, res: Response): void {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  const transport = sessionId ? transportMap.get(sessionId) : undefined;
  if (!sessionId || !transport) {
    badRequest(res, "Bad Request: missing or unknown Mcp-Session-Id.");
    return;
  }
  if (!sessionOwnerMatches(req, sessionId)) {
    unauthorized(res);
    return;
  }
  updateSessionActivity(sessionId);
  void sessionContext.run(sessionId, async () => {
    try {
      await transport.handleRequest(req as IncomingMessage, res);
    } catch {
      internalError(res);
    }
  }).catch(() => {
    internalError(res);
  });
}

export function handleMcpDelete(req: Request, res: Response): void {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  const transport = sessionId ? transportMap.get(sessionId) : undefined;
  if (!sessionId || !transport) {
    badRequest(res, "Bad Request: missing or unknown Mcp-Session-Id.");
    return;
  }
  if (!sessionOwnerMatches(req, sessionId)) {
    unauthorized(res);
    return;
  }
  updateSessionActivity(sessionId);
  void sessionContext.run(sessionId, async () => {
    try {
      await transport.handleRequest(req as IncomingMessage, res);
    } catch {
      internalError(res);
    }
  }).catch(() => {
    internalError(res);
  });
}

const SESSION_TTL_MS = env.MCP_SESSION_TTL_MS;

const reapingInterval = setInterval(() => {
  const now = Date.now();
  for (const [sessionId, session] of sessions.entries()) {
    if (now - session.lastActivity > SESSION_TTL_MS) {
      // Await the close so a rejected promise is logged rather than surfacing as
      // an unhandled rejection or leaving a dangling transport.
      void session.transport.close().catch((err: unknown) => {
        logger.warn({ err: err instanceof Error ? err.message : String(err), sessionId }, "mcp session reaper: transport close failed");
      });
      removeSession(sessionId);
    }
  }
  for (const [sessionId, reservation] of pendingReservations) {
    if (now - reservation.timestamp > SESSION_TTL_MS) {
      pendingReservations.delete(sessionId);
      if (sessionStore) {
        sessionStore.remove(reservation.identity, sessionId).catch(() => {});
      }
    }
  }
}, 60000);

reapingInterval.unref();

export function stopReaping(): void {
  clearInterval(reapingInterval);
}
