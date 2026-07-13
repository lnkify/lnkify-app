import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express4";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { ApolloServerPluginLandingPageDisabled } from "@apollo/server/plugin/disabled";
import express from "express";
import http from "http";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import depthLimit from "graphql-depth-limit";
import { GraphQLError } from "graphql";

import schema from "./schema";
import { handleAll } from "./routes/all";
import { handleQR } from "./routes/qr";
import { handleBio } from "./routes/bio";
import { resolveUserId, getUserId } from "./utils/auth";
import { env, validateStartupEnv } from "./utils/env";
import { getEntitlements } from "./billing/quota";
import type { Entitlements } from "./billing/entitlements";
import { ensurePricingSeed } from "./billing/seedPricing";
import { loadPricingCache, startPricingRefresh, getBillingPlans, getRefillPack } from "./billing/pricingCache";
import { initSentry, Sentry } from "./utils/sentry";
import { purgeOldHits } from "./utils/purgeHits";
import { logger } from "./utils/logger";
import { anonymizeIp } from "./utils/ipAnonymizer";
import { MemoryStore } from "./utils/rateLimit/memoryStore";
import { RedisRateLimitStore } from "./utils/rateLimit/redisStore";
import { getRedis } from "./utils/redis";
import { handleStripeWebhook } from "./billing/webhook";
import { handleTlsCheck } from "./routes/internalTlsCheck";
import { rateLimitMiddleware } from "./middleware/rateLimit";
import { authRateLimitMiddleware } from "./middleware/authRateLimit";
import { buildMcpServer } from "./mcp/server";
import { mcpAuth } from "./mcp/auth";
import { handleMcpPost, handleMcpGet, handleMcpDelete, setMcpServerFactory, setSessionStore, setTransportPrisma, sessions } from "./mcp/transport";
import { RedisIdempotencyAdapter } from "./mcp/redisIdempotencyAdapter";
import { RedisSessionStore } from "./mcp/redisSessionStore";
import { MemoryAdapter } from "@reaatech/idempotency-middleware";
import { renderLlmsTxt, renderLlmsFullTxt, getRegisteredTools } from "./mcp/llms";

dotenv.config();

initSentry();

const PORT = process.env.PORT || 4000;
const prisma = new PrismaClient();

const main = async (): Promise<void> => {
  // Fail fast on missing/weak secrets at boot rather than on first auth.
  validateStartupEnv();

  // Pricing lives in the DB. Seed the catalog (idempotent), load it into the
  // in-memory cache, and refresh on a TTL so edits appear without a restart.
  // loadPricingCache throws if the table is empty → fail fast rather than
  // serve a site with no plans.
  await ensurePricingSeed(prisma);
  await loadPricingCache(prisma);
  startPricingRefresh(prisma);

  const app = express();
  const httpServer = http.createServer(app);
  httpServer.keepAliveTimeout = 65000;
  httpServer.headersTimeout = 66000;
  httpServer.requestTimeout = 30000;
  httpServer.maxConnections = 1000;
  httpServer.on("connection", (socket) => {
    socket.setTimeout(30000);
    socket.on("timeout", () => socket.destroy());
  });

  if (process.env.TRUST_PROXY && process.env.TRUST_PROXY !== "false") {
    const tp = process.env.TRUST_PROXY;
    // "true" trusts the whole chain (spoofable); a bare number is a hop count
    // (e.g. "1" behind a single Caddy proxy); anything else is an IP/subnet list.
    app.set("trust proxy",
      tp === "true" ? true : /^\d+$/.test(tp) ? parseInt(tp, 10) : tp,
    );
  }

  app.get("/internal/tls-check", (req, res) => {
    handleTlsCheck(req, res, prisma).catch((_err: unknown) => {
      if (!res.headersSent) res.status(500).json({ error: "Internal error" });
    });
  });

  app.post("/webhooks/stripe", express.raw({ type: "application/json" }), (req, res) => {
    handleStripeWebhook(req, res, prisma).catch((err: unknown) => {
      logger.error({ err }, "stripe webhook unhandled error");
      if (!res.headersSent) res.status(500).json({ error: "Internal server error" });
    });
  });

  app.use(express.json({ limit: "256kb" }));
  app.use(express.urlencoded({ extended: false, limit: "256kb" }));

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-XSS-Protection", "0");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    // Strict CSP. Responses are JSON (API), 302 redirects, or server-rendered
    // bio/QR pages: those use an inline <style> block (allowed) but never inline
    // or external scripts, so script-src 'none' is safe defense-in-depth against
    // any injected markup. img-src allows user avatars/link images over https.
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    if (process.env.NODE_ENV === "production") {
      res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
    }
    next();
  });

  app.use((req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      const clientIp = req.ip ?? "";
      const loggedIp = env.IP_ANONYMIZE ? anonymizeIp(clientIp) : clientIp;
      logger.info({
        method: req.method,
        path: req.path,
        status: res.statusCode,
        duration: Date.now() - start,
        ip: loggedIp,
      }, "request completed");
    });
    next();
  });

  {
    const corsOrigin = process.env.CORS_ORIGIN || process.env.APP_URL || "";
    if (corsOrigin) {
      app.use((req, res, next) => {
        const origin = req.headers.origin;
        if (origin === corsOrigin) {
          res.setHeader("Access-Control-Allow-Origin", corsOrigin);
          res.setHeader("Vary", "Origin");
          if (req.method === "OPTIONS") {
            res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
            res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Mcp-Session-Id, x-api-key");
            res.setHeader("Access-Control-Max-Age", "86400");
            return res.status(204).end();
          }
        } else if (req.method === "OPTIONS") {
          // Preflight from a disallowed origin: terminate here rather than
          // leaking the request to downstream handlers (which would 404/405
          // and reveal route shape). No CORS headers are emitted.
          return res.status(403).end();
        }
        next();
      });
    }
  }

  const redis = await getRedis();
  const rateLimitStore = redis ? new RedisRateLimitStore(redis) : new MemoryStore();

  // Shared MCP idempotency cache: Redis (cross-replica) when configured, else
  // in-memory. One adapter instance is shared across every per-session server.
  const idempotencyAdapter = redis ? new RedisIdempotencyAdapter(redis) : new MemoryAdapter();
  await idempotencyAdapter.connect();

  // Cross-replica MCP session caps/presence, when Redis is available.
  setSessionStore(redis ? new RedisSessionStore(redis) : null);
  setTransportPrisma(prisma);

  const graphqlLimit = env.RATELIMIT_GRAPHQL_PER_MIN;
  const redirectLimit = env.RATELIMIT_REDIRECT_PER_MIN;
  const mcpLimit = env.RATELIMIT_MCP_PER_MIN;

  // Load (creating a Free row if missing) the caller's entitlements once. Used
  // by the /graphql auth middleware so the rate-limit bucket and the Apollo
  // context share a single subscription read per request.
  const resolveEntitlements = async (userId: string): Promise<Entitlements | null> => {
    try {
      let sub = await prisma.subscription.findUnique({ where: { userId } });
      if (!sub) {
        const anchorDay = Math.min(new Date().getUTCDate(), 28);
        sub = await prisma.subscription.create({
          data: { userId, plan: "FREE", status: "ACTIVE", anchorDay },
        }).catch(() => null);
      }
      return sub ? getEntitlements(sub) : null;
    } catch {
      return null;
    }
  };

  // Resolve the caller's credential (and entitlements) once per request
  app.use("/graphql", (req, _res, next) => {
    resolveUserId(req, prisma)
      .then(async (auth) => {
        req.auth = auth;
        req.entitlements = auth.userId ? await resolveEntitlements(auth.userId) : null;
        next();
      })
      .catch(next);
  });

  // Auth rate limit — strict bucket for credential endpoints
  app.use("/graphql", authRateLimitMiddleware({
    store: rateLimitStore,
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MINUTES * 60000,
    limit: env.AUTH_RATE_LIMIT_MAX,
    hourWindowMs: env.AUTH_RATE_LIMIT_HOUR_WINDOW_MINUTES * 60000,
    hourLimit: env.AUTH_RATE_LIMIT_HOUR_MAX,
  }));

  // GraphQL rate limit
  app.use("/graphql", rateLimitMiddleware({
    store: rateLimitStore,
    bucketKey: (req) =>
      req.auth?.apiKeyId
        ? `graphql:key:${req.auth.apiKeyId}`
        : req.auth?.userId
          ? `graphql:user:${req.auth.userId}`
          : `graphql:ip:${req.ip}`,
    limit: (req) => {
      // Reuses the entitlements resolved in the auth middleware — no extra query.
      const ent = req.entitlements;
      if (ent?.apiAccess) return ent.rateLimit.graphqlPerMin;
      return graphqlLimit;
    },
    windowMs: 60000,
  }));

  const server = new ApolloServer({
    schema,
    validationRules: [depthLimit(5)],
    introspection: process.env.NODE_ENV !== "production",
    formatError: (formattedError, error) => {
      if (Sentry.isInitialized()) {
        Sentry.captureException(error instanceof Error ? error : formattedError);
      }
      if (process.env.NODE_ENV === "production") {
        if (!(error instanceof GraphQLError)) {
          return {
            message: "Internal server error",
          };
        }
      }
      return formattedError;
    },
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer }),
      ...(process.env.NODE_ENV === "production"
        ? [ApolloServerPluginLandingPageDisabled()]
        : []),
    ],
  });

  await server.start();

  app.use(
    "/graphql",
    // Body is already parsed by the global express.json() above (the Stripe
    // webhook is mounted before it with express.raw), so no per-route parser.
    expressMiddleware(server, {
      context: async ({ req }) => {
        const auth = req.auth ?? await resolveUserId(req, prisma);
        // Reuse the entitlements resolved in the auth middleware; only recompute
        // on the defensive path where the middleware didn't run (req.auth unset).
        const entitlements = req.entitlements !== undefined
          ? req.entitlements
          : auth.userId ? await resolveEntitlements(auth.userId) : null;

        return {
          request: req,
          prisma,
          userId: auth.userId,
          apiKeyId: auth.apiKeyId,
          jti: auth.jti,
          getUserId,
          rateLimitStore,
          redis,
          entitlements,
        };
      },
    }),
  );

  // MCP server
  const mcpEnabled = env.MCP_ENABLED !== "false";
  const mcpPath = env.MCP_PATH;
  let mcpTools: { name: string; description: string }[] = [];

  if (mcpEnabled) {
    // Build one server at startup solely to populate the llms.txt tool registry,
    // then capture the full tool list once. Per-session servers are built fresh by
    // the factory below (registerToolInfo dedupes, so it never grows the registry).
    buildMcpServer(prisma, rateLimitStore, idempotencyAdapter);
    mcpTools = getRegisteredTools();
    setMcpServerFactory(() => buildMcpServer(prisma, rateLimitStore, idempotencyAdapter));

    // Resolve auth for MCP and set SDK AuthInfo on request
    app.use(mcpPath, (req, _res, next) => {
      resolveUserId(req, prisma)
        .then((auth) => {
          if (auth.userId) {
            req.auth = {
              userId: auth.userId,
              apiKeyId: auth.apiKeyId,
              jti: auth.jti,
              token: "",
              clientId: auth.userId,
              // Default grants the caller every action on their OWN resources,
              // Default to a READ-ONLY scope set: every list/get/whoami tool
              // works out of the box, but all mutating tools (create/update/
              // delete/add/verify) are denied unless the operator explicitly
              // opts into writes via MCP_SCOPES (e.g. ["links:*","bio:write"]
              // or "*" for full admin). This fails closed: a leaked key can
              // only read, and any new/unmapped tool (scope "*") is denied.
              scopes: env.MCP_SCOPES ?? [
                "account:read",
                "links:read",
                "domains:read",
                "webhooks:read",
                "bio:read",
              ],
              extra: { userId: auth.userId, apiKeyId: auth.apiKeyId },
            };
          }
          next();
        })
        .catch(next);
    });

    // Strict per-IP throttle for UNAUTHENTICATED MCP requests — session
    // initialize and credential-validation attempts. Runs after auth resolution
    // (so valid callers carry req.auth) but before the auth gate, and only
    // counts requests with no resolved user, so a brute-force / leaked-key probe
    // loop is bounded much tighter than the general authenticated MCP bucket.
    const mcpInitLimit = env.MCP_INIT_RATE_LIMIT_PER_MIN;
    const mcpInitLimiter = rateLimitMiddleware({
      store: rateLimitStore,
      bucketKey: (req) => `mcp:init:ip:${req.ip}`,
      limit: () => mcpInitLimit,
      windowMs: 60000,
    });
    app.use(mcpPath, (req, res, next) => {
      if (typeof req.auth?.extra?.userId === "string") return next();
      mcpInitLimiter(req, res, next);
    });

    // Auth gate for MCP
    const mcpAuthMiddleware = mcpAuth(prisma);
    app.use(mcpPath, (req, res, next) => {
      mcpAuthMiddleware(req, res, next).catch(next);
    });

    // MCP rate limit
    app.use(mcpPath, rateLimitMiddleware({
      store: rateLimitStore,
      bucketKey: (req) => {
        const extra = req.auth?.extra;
        const apiKeyId = extra?.apiKeyId;
        const userId = extra?.userId;
        if (typeof apiKeyId === "string") return `mcp:key:${apiKeyId}`;
        if (typeof userId === "string") return `mcp:user:${userId}`;
        return `mcp:ip:${req.ip}`;
      },
      limit: async (req) => {
        const extra = req.auth?.extra;
        const userId = extra?.userId;
        if (typeof userId !== "string") return mcpLimit;
        const storedEnt = extra?.entitlements;
        if (storedEnt && typeof storedEnt === "object" && "rateLimit" in storedEnt) {
          const rl = (storedEnt as Record<string, unknown>).rateLimit as Record<string, unknown>;
          if (typeof rl?.mcpPerMin === "number") return rl.mcpPerMin;
        }
        try {
          const sub = await prisma.subscription.findUnique({ where: { userId } });
          if (!sub) return mcpLimit;
          const ent = getEntitlements(sub);
          if (ent.mcpAccess) return ent.rateLimit.mcpPerMin;
          return mcpLimit;
        } catch {
          return mcpLimit;
        }
      },
      windowMs: 60000,
    }));

    // MCP routes — the transport layer owns session lifecycle (create on
    // initialize, reuse by Mcp-Session-Id, 400 otherwise). Body is parsed by the
    // global express.json() above.
    app.post(mcpPath, (req, res) => {
      handleMcpPost(req, res);
    });

    app.get(mcpPath, (req, res) => {
      handleMcpGet(req, res);
    });

    app.delete(mcpPath, (req, res) => {
      handleMcpDelete(req, res);
    });

    logger.info({ path: mcpPath }, "mcp server mounted");
  }

  const appRouter = express.Router();

  // The dashboard SPA now lives on its own subdomain (app.lnkify.io), served by
  // the frontend container at root. The apex host is API + slug-redirects only;
  // bare "/" sends visitors to the app.
  appRouter.get("/", (_req, res) => res.redirect(`${env.APP_URL}/dash`));

  // llms.txt and llms-full.txt - before slug catch-all. URLs come from env so a
  // self-hosted deployment advertises its own endpoints, not the hosted SaaS.
  const llmsUrls = {
    mcp: env.MCP_PUBLIC_URL,
    graphql: `${env.PUBLIC_BASE_URL}/graphql`,
    app: env.APP_URL,
    docs: env.DOCS_URL,
    base: env.PUBLIC_BASE_URL,
  };
  appRouter.get("/llms.txt", (_req, res) => {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(renderLlmsTxt(mcpTools, llmsUrls));
  });
  appRouter.get("/llms-full.txt", (_req, res) => {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(renderLlmsFullTxt(mcpTools, llmsUrls));
  });

  // Public pricing snapshot from the DB catalog. Same data as the `plans`
  // GraphQL query; exists so the static marketing site (no GraphQL client) can
  // fetch pricing at build time and stop hand-duplicating it.
  appRouter.get("/plans.json", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({
      plans: getBillingPlans(),
      refills: {
        STARTER: getRefillPack("STARTER"),
        PRO: getRefillPack("PRO"),
      },
    });
  });

  // QR generation and bio rendering are heavier than a plain redirect and sit
  // before the redirect limiter below, so give them their own per-IP limit.
  const assetLimiter = rateLimitMiddleware({
    store: rateLimitStore,
    bucketKey: (req) => `asset:ip:${req.ip}`,
    limit: redirectLimit,
    windowMs: 60000,
  });

  // QR code routes — before slug catch-all
  appRouter.get("/:slug/qr.:format", assetLimiter, (req, res) => {
    handleQR(req, res, prisma).catch((err: unknown) => {
      logger.error({ err }, "qr code handler error");
      if (!res.headersSent) res.status(500).send("Internal Server Error");
    });
  });

  // Bio page routes — before slug catch-all
  appRouter.get("/bio/:slug", assetLimiter, (req, res) => {
    handleBio(req, res, prisma).catch((err: unknown) => {
      logger.error({ err }, "bio page handler error");
      if (!res.headersSent) res.status(500).send("Internal Server Error");
    });
  });

  // Redirect path rate limit
  appRouter.use(rateLimitMiddleware({
    store: rateLimitStore,
    bucketKey: (req) => `redirect:ip:${req.ip}`,
    limit: redirectLimit,
    windowMs: 60000,
  }));

  appRouter.get("*", (req, res) => {
    handleAll(req, res, prisma).catch((err: unknown) => {
      logger.error({ err }, "unhandled error in handleAll");
      if (!res.headersSent) res.status(500).send("Internal Server Error");
    });
  });

  app.get("/healthz", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  app.get("/readyz", (_req, res) => {
    // Verify the DB, and Redis too when it's configured — otherwise a dead
    // Redis (rate limits, sessions, blocklist) would still report ready.
    const checks: Promise<unknown>[] = [prisma.$queryRaw`SELECT 1`];
    if (redis) checks.push(redis.ping());
    Promise.all(checks)
      .then(() => res.status(200).json({ status: "ok" }))
      .catch(() => res.status(503).json({ status: "error" }));
  });

  app.use(appRouter);

  if (Sentry.isInitialized()) {
    Sentry.setupExpressErrorHandler(app);
  }

  const graphqlPath = "/graphql";

  await new Promise<void>((resolve) => httpServer.listen({ port: Number(PORT) }, resolve));
  logger.info({ port: PORT, graphqlPath }, "server listening");

  if (env.IP_RETENTION_DAYS) {
    const purgeInterval = setInterval(() => {
      purgeOldHits(prisma).then(count => {
        if (count > 0) logger.info({ count }, "purged old hits");
      }).catch(err => {
        logger.error({ err: (err as Error).message }, "hit purge failed");
      });
    }, 86400000); // daily
    purgeInterval.unref();
  }

  let shuttingDown = false;

  async function shutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "shutdown initiated");

    await new Promise<void>((resolve) => {
      httpServer.close(() => {
        logger.info("http server closed");
        resolve();
      });
    });

    const forceExitTimer = setTimeout(forceExit, 10000).unref();

    for (const [_sessionId, session] of sessions.entries()) {
      try { await session.transport.close(); } catch { /* ignore */ }
    }

    await new Promise((resolve) => setTimeout(resolve, 2000));

    await prisma.$disconnect();
    if (redis) {
      try { await redis.quit(); } catch { /* ignore */ }
    }
    clearTimeout(forceExitTimer);
    logger.info("shutdown complete");
    process.exit(0);
  }

  function forceExit() {
    logger.error("forced shutdown after timeout");
    process.exit(1);
  }

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
};

main().catch((err: unknown) => {
  logger.error({ err }, "failed to start server");
  process.exit(1);
});
