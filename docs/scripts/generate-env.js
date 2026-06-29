import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const envTsPath = path.resolve(__dirname, "../../server/src/utils/env.ts");
const envTs = fs.readFileSync(envTsPath, "utf-8");

const descriptions = {
  JWT_SECRET: "Secret key used to sign JWT authentication tokens.",
  DATABASE_URL: "PostgreSQL connection string (e.g. postgresql://user:password@host:port/db).",
  PORT: "HTTP port the server listens on (default: 4000).",
  NODE_ENV: "Environment mode (development, production, test).",
  TRUST_PROXY:
    'Number of trusted proxy hops in front of the server (default: 1, the single Caddy hop). req.ip is taken from the corresponding X-Forwarded-For entry. Avoid "true" in production — it trusts the entire client-controlled XFF chain.',
  APP_URL:
    "Public dashboard origin (the app. subdomain, e.g. https://app.lnkify.io). Used for Stripe return URLs and upgrade links surfaced to users.",
  IPREGISTRY_API_KEY:
    "API key for ipregistry.co geolocation lookups. Optional but enables per-click IP data.",
  APIKEY_PEPPER: "Pepper value (HMAC secret) used to hash API keys before storage. Required.",
  RATELIMIT_GRAPHQL_PER_MIN:
    "Max GraphQL requests per minute per identity bucket (default: 120).",
  RATELIMIT_MCP_PER_MIN:
    "Max MCP requests per minute per identity bucket (default: 120).",
  RATELIMIT_REDIRECT_PER_MIN:
    "Max redirect follows per minute per IP (default: 600).",
  RATELIMIT_BULK_PER_MIN: "Max bulk operations per minute (default: 10).",
  BULK_MAX_ITEMS:
    "Max items allowed in a single bulk create/update/delete call (default: 100).",
  MCP_ENABLED: "Enable the Model Context Protocol server (default: true).",
  MCP_PATH: "Mount path for the MCP server (default: /mcp).",
  REQUIRE_AUTH_FOR_CREATE:
    "Require authentication to create shortlinks. When false, anonymous links are allowed (default: false).",
  AUTH_RATE_LIMIT_WINDOW_MINUTES:
    "Window (minutes) for the strict auth-mutation rate-limit bucket — login/signup/resetPassword (default: 1).",
  AUTH_RATE_LIMIT_MAX:
    "Max auth mutations per short window per IP (default: 5).",
  AUTH_RATE_LIMIT_HOUR_WINDOW_MINUTES:
    "Window (minutes) for the long auth-mutation rate-limit bucket (default: 60).",
  AUTH_RATE_LIMIT_HOUR_MAX:
    "Max auth mutations per long window per IP (default: 20).",
  LOG_LEVEL:
    "pino log level (trace, debug, info, warn, error, fatal). Defaults to info (debug in development).",
  SENTRY_DSN:
    "Sentry DSN for error tracking. Error reporting is disabled when unset.",
  REDIS_URL:
    "Redis connection URL. When set, rate-limit, MCP session, and idempotency state use Redis (required for multi-replica); in-memory otherwise.",
  CORS_ORIGIN:
    "Allowed CORS origin for the API. Unset means same-origin only (no cross-origin CORS headers emitted).",
  IP_ANONYMIZE:
    "Anonymize stored client IPs on hit records (truncate/anonymize) for privacy (default: false).",
  IP_RETENTION_DAYS:
    "Auto-purge hit records older than this many days. Unset disables retention purging.",
  MCP_SCOPES:
    "Comma-separated OAuth-style scopes (resource:action) granted to MCP credentials. Defaults to every action on the caller's own resources (links:*, domains:*, webhooks:*, bio:*, account:*) but NOT the admin wildcard. Set to a narrower list (e.g. links:read,account:read) for a read-only deployment, or \"*\" for full admin including future/unmapped tools.",
  MCP_SESSION_TTL_MS:
    "Idle MCP session time-to-live in milliseconds before it is reaped (default: 1800000 = 30 min).",
  MCP_MAX_SESSIONS:
    "Global cap on concurrent MCP sessions across all identities (default: 100).",
  MCP_MAX_SESSIONS_PER_IDENTITY:
    "Cap on concurrent MCP sessions per identity (user/API key) (default: 10).",
  SLUG_CACHE_TTL_MS:
    "In-memory slug→target redirect cache entry time-to-live in milliseconds (default: 60000 = 1 min).",
  SLUG_CACHE_MAX_SIZE:
    "Maximum number of entries in the in-memory slug→target redirect cache (default: 50000).",
  STRIPE_SECRET_KEY:
    "Stripe restricted API key for server-side operations (required for billing). Billing is disabled when unset.",
  STRIPE_WEBHOOK_SECRET:
    "Stripe webhook signing secret for verifying webhook signatures (required for billing).",
  STRIPE_AUTO_TAX:
    "Enable Stripe automatic tax collection (requires Stripe tax settings). Defaults to false.",
  STRIPE_PRICE_STARTER_MONTHLY:
    "Stripe Price ID for the Starter monthly recurring subscription.",
  STRIPE_PRICE_STARTER_ANNUAL:
    "Stripe Price ID for the Starter annual recurring subscription.",
  STRIPE_PRICE_PRO_MONTHLY:
    "Stripe Price ID for the Pro monthly recurring subscription.",
  STRIPE_PRICE_PRO_ANNUAL:
    "Stripe Price ID for the Pro annual recurring subscription.",
  STRIPE_PRICE_REFILL_STARTER:
    "Stripe Price ID for the Starter auto-refill one-off pack (500 links, $4.49).",
  STRIPE_PRICE_REFILL_PRO:
    "Stripe Price ID for the Pro auto-refill one-off pack (1,250 links, $6.49).",
  BILLING_SUCCESS_URL:
    "URL to redirect users after successful Stripe Checkout or Portal session.",
  BILLING_CANCEL_URL:
    "URL to redirect users after cancelled Stripe Checkout session.",
  BILLING_GRACE_DAYS:
    "Number of days a PAST_DUE subscription keeps paid-plan entitlements before falling back to FREE (default: 3).",
  BILLING_ENFORCE:
    "Enable hard quota and feature enforcement. When false, usage is counted but not blocked (shadow mode, default: false).",
  PUBLIC_BASE_URL:
    "Public origin where short links / bio pages resolve (the apex). Used to build absolute short URLs such as QR codes (default: https://lnkify.io).",
  MCP_PUBLIC_URL:
    "Public origin of the remote MCP server, advertised in llms.txt (default: https://mcp.lnkify.io).",
  DOCS_URL:
    "Public docs origin, advertised in llms.txt (default: https://docs.lnkify.io).",
  MCP_INIT_RATE_LIMIT_PER_MIN:
    "Strict per-IP limit for unauthenticated MCP requests (session initialize / failed credential validation), tighter than the general MCP bucket (default: 20).",
  APIKEY_MAX_TTL_DAYS:
    "Maximum lifetime (days) a user-created API key may be given; createApiKey rejects longer expiries (default: 365).",
  DIRECT_URL:
    "Direct (session-mode) Postgres connection used by prisma migrate / db-init. Migrations cannot run through a transaction pooler.",
};

// Match every env getter regardless of return type: string, boolean, number,
// string[], optionally "| undefined". Bodies here are single expressions with
// no nested braces, so [^}]+ is sufficient.
const getterPattern =
  /get\s+(\w+)\(\)\s*:\s*((?:string|boolean|number)(?:\[\])?)(\s*\|\s*undefined)?\s*\{([^}]+)\}/g;

function normalizeType(baseType) {
  if (baseType === "string[]") return "list";
  return baseType; // string | boolean | number
}

function extractDefault(baseType, optional, body) {
  if (body.includes("required(")) return null; // required vars have no default
  if (optional) return null; // "| undefined" getters default to undefined

  // parseIntOrThrow(key, raw, fallback, min?) — extract the fallback
  const parseIntMatch = body.match(/parseIntOrThrow\s*\(\s*"[^"]*"\s*,\s*[^,]+,\s*(\d+)/);
  if (parseIntMatch) {
    const n = Number(parseIntMatch[1]);
    return Number.isNaN(n) ? null : n;
  }

  // Quoted default via ?? "x" or || "x" (covers string and number-as-string).
  const quoted = body.match(/(?:\?\?|\|\|)\s*"([^"]+)"/);
  if (quoted) {
    const raw = quoted[1];
    if (baseType === "number") {
      const n = Number(raw);
      return Number.isNaN(n) ? raw : n;
    }
    if (baseType === "boolean") return raw === "true";
    return raw;
  }

  // Bare boolean default via ?? true / ?? false (e.g. toBool(...) ?? false).
  const boolDefault = body.match(/\?\?\s*(true|false)\b/);
  if (boolDefault) return boolDefault[1] === "true";

  return null;
}

const vars = [];
let match;
while ((match = getterPattern.exec(envTs)) !== null) {
  const name = match[1];
  const baseType = match[2];
  const optional = Boolean(match[3]);
  const body = match[4].trim();

  const isRequired = body.includes("required(");

  vars.push({
    name,
    required: isRequired,
    type: normalizeType(baseType),
    default: extractDefault(baseType, optional, body),
    description: descriptions[name] || "",
  });
}

const missing = vars.filter((v) => !v.description).map((v) => v.name);
if (missing.length > 0) {
  console.warn(`WARNING: env vars missing descriptions: ${missing.join(", ")}`);
}

const outputDir = path.resolve(__dirname, "../.vitepress/data");
fs.mkdirSync(outputDir, { recursive: true });
const outputPath = path.resolve(outputDir, "env.json");
fs.writeFileSync(outputPath, JSON.stringify(vars, null, 2) + "\n");

console.log(`Generated env.json with ${vars.length} variables.`);
