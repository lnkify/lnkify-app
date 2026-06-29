function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function toBool(val: string | undefined): boolean | undefined {
  if (val === undefined) return undefined;
  return val.toLowerCase() === "true";
}

function parseIntOrThrow(key: string, raw: string | undefined, fallback: number, min?: number): number {
  const n = raw ? parseInt(raw, 10) : fallback;
  if (!Number.isFinite(n)) {
    throw new Error(`Invalid numeric value for ${key}: ${raw ?? "(default)"}`);
  }
  if (min !== undefined && n < min) {
    throw new Error(`${key} must be >= ${min}, got ${n}`);
  }
  return n;
}

export const env = {
  get JWT_SECRET(): string {
    const secret = required("JWT_SECRET");
    // HS256 keys must be at least 256 bits. Reject anything shorter so a weak
    // secret can't slip into a deployment.
    if (secret.length < 32) {
      throw new Error("JWT_SECRET must be at least 32 characters (256 bits) for HS256");
    }
    return secret;
  },
  get DATABASE_URL(): string {
    return required("DATABASE_URL");
  },
  get PORT(): string | undefined {
    return process.env.PORT;
  },
  get NODE_ENV(): string | undefined {
    return process.env.NODE_ENV;
  },
  get TRUST_PROXY(): string | undefined {
    return process.env.TRUST_PROXY;
  },
  get IPREGISTRY_API_KEY(): string | undefined {
    return process.env.IPREGISTRY_API_KEY;
  },
  get APIKEY_PEPPER(): string {
    const pepper = required("APIKEY_PEPPER");
    // The pepper is the HMAC secret protecting API-key hashes at rest; a short
    // value weakens it. Enforce the same 256-bit floor as JWT_SECRET.
    if (pepper.length < 32) {
      throw new Error("APIKEY_PEPPER must be at least 32 characters (256 bits)");
    }
    return pepper;
  },
  get APIKEY_MAX_TTL_DAYS(): number {
    return parseIntOrThrow("APIKEY_MAX_TTL_DAYS", process.env.APIKEY_MAX_TTL_DAYS, 365, 1);
  },
  get RATELIMIT_GRAPHQL_PER_MIN(): number {
    return parseIntOrThrow("RATELIMIT_GRAPHQL_PER_MIN", process.env.RATELIMIT_GRAPHQL_PER_MIN, 120, 1);
  },
  get RATELIMIT_MCP_PER_MIN(): number {
    return parseIntOrThrow("RATELIMIT_MCP_PER_MIN", process.env.RATELIMIT_MCP_PER_MIN, 120, 1);
  },
  get RATELIMIT_REDIRECT_PER_MIN(): number {
    return parseIntOrThrow("RATELIMIT_REDIRECT_PER_MIN", process.env.RATELIMIT_REDIRECT_PER_MIN, 600, 1);
  },
  get RATELIMIT_BULK_PER_MIN(): number {
    return parseIntOrThrow("RATELIMIT_BULK_PER_MIN", process.env.RATELIMIT_BULK_PER_MIN, 10, 1);
  },
  // Strict per-IP limit for UNAUTHENTICATED MCP requests (session initialize /
  // failed credential validation). Tighter than the general MCP bucket so a
  // brute-force or leaked-key loop is bounded harder. Default 20/min.
  get MCP_INIT_RATE_LIMIT_PER_MIN(): number {
    return parseIntOrThrow("MCP_INIT_RATE_LIMIT_PER_MIN", process.env.MCP_INIT_RATE_LIMIT_PER_MIN, 20, 1);
  },
  get BULK_MAX_ITEMS(): number {
    return parseIntOrThrow("BULK_MAX_ITEMS", process.env.BULK_MAX_ITEMS, 100, 1);
  },
  get MCP_ENABLED(): string {
    return process.env.MCP_ENABLED ?? "true";
  },
  get MCP_PATH(): string {
    return process.env.MCP_PATH ?? "/mcp";
  },
  get REQUIRE_AUTH_FOR_CREATE(): boolean {
    return (process.env.REQUIRE_AUTH_FOR_CREATE ?? "false").toLowerCase() === "true";
  },
  get AUTH_RATE_LIMIT_WINDOW_MINUTES(): number {
    return parseIntOrThrow("AUTH_RATE_LIMIT_WINDOW_MINUTES", process.env.AUTH_RATE_LIMIT_WINDOW_MINUTES, 1, 1);
  },
  get AUTH_RATE_LIMIT_MAX(): number {
    return parseIntOrThrow("AUTH_RATE_LIMIT_MAX", process.env.AUTH_RATE_LIMIT_MAX, 5, 1);
  },
  get AUTH_RATE_LIMIT_HOUR_WINDOW_MINUTES(): number {
    return parseIntOrThrow("AUTH_RATE_LIMIT_HOUR_WINDOW_MINUTES", process.env.AUTH_RATE_LIMIT_HOUR_WINDOW_MINUTES, 60, 1);
  },
  get AUTH_RATE_LIMIT_HOUR_MAX(): number {
    return parseIntOrThrow("AUTH_RATE_LIMIT_HOUR_MAX", process.env.AUTH_RATE_LIMIT_HOUR_MAX, 20, 1);
  },
  get LOG_LEVEL(): string | undefined {
    return process.env.LOG_LEVEL;
  },
  get SENTRY_DSN(): string | undefined {
    return process.env.SENTRY_DSN;
  },
  get IP_ANONYMIZE(): boolean {
    return toBool(process.env.IP_ANONYMIZE) ?? false;
  },
  get IP_RETENTION_DAYS(): number | undefined {
    const val = process.env.IP_RETENTION_DAYS;
    if (!val) return undefined;
    const n = parseInt(val, 10);
    if (!Number.isFinite(n) || n < 0) {
      throw new Error(`Invalid numeric value for IP_RETENTION_DAYS: ${val}`);
    }
    return n;
  },
  get MCP_SCOPES(): string[] | undefined {
    const raw = process.env.MCP_SCOPES;
    if (!raw) return undefined;
    return raw.split(",").map(s => s.trim()).filter(Boolean);
  },
  get REDIS_URL(): string | undefined {
    return process.env.REDIS_URL;
  },
  get MCP_SESSION_TTL_MS(): number {
    return parseIntOrThrow("MCP_SESSION_TTL_MS", process.env.MCP_SESSION_TTL_MS, 1800000, 1);
  },
  get MCP_MAX_SESSIONS(): number {
    return parseIntOrThrow("MCP_MAX_SESSIONS", process.env.MCP_MAX_SESSIONS, 100, 1);
  },
  get MCP_MAX_SESSIONS_PER_IDENTITY(): number {
    return parseIntOrThrow("MCP_MAX_SESSIONS_PER_IDENTITY", process.env.MCP_MAX_SESSIONS_PER_IDENTITY, 10, 1);
  },
  get SLUG_CACHE_TTL_MS(): number {
    return parseIntOrThrow("SLUG_CACHE_TTL_MS", process.env.SLUG_CACHE_TTL_MS, 60000, 1);
  },
  get SLUG_CACHE_MAX_SIZE(): number {
    return parseIntOrThrow("SLUG_CACHE_MAX_SIZE", process.env.SLUG_CACHE_MAX_SIZE, 50000, 1);
  },
  get STRIPE_SECRET_KEY(): string | undefined {
    return process.env.STRIPE_SECRET_KEY;
  },
  get STRIPE_WEBHOOK_SECRET(): string | undefined {
    return process.env.STRIPE_WEBHOOK_SECRET;
  },
  get STRIPE_AUTO_TAX(): boolean {
    return toBool(process.env.STRIPE_AUTO_TAX) ?? false;
  },
  get STRIPE_PRICE_STARTER_MONTHLY(): string | undefined {
    return process.env.STRIPE_PRICE_STARTER_MONTHLY;
  },
  get STRIPE_PRICE_STARTER_ANNUAL(): string | undefined {
    return process.env.STRIPE_PRICE_STARTER_ANNUAL;
  },
  get STRIPE_PRICE_PRO_MONTHLY(): string | undefined {
    return process.env.STRIPE_PRICE_PRO_MONTHLY;
  },
  get STRIPE_PRICE_PRO_ANNUAL(): string | undefined {
    return process.env.STRIPE_PRICE_PRO_ANNUAL;
  },
  get STRIPE_PRICE_REFILL_STARTER(): string | undefined {
    return process.env.STRIPE_PRICE_REFILL_STARTER;
  },
  get STRIPE_PRICE_REFILL_PRO(): string | undefined {
    return process.env.STRIPE_PRICE_REFILL_PRO;
  },
  get BILLING_SUCCESS_URL(): string | undefined {
    return process.env.BILLING_SUCCESS_URL;
  },
  get BILLING_CANCEL_URL(): string | undefined {
    return process.env.BILLING_CANCEL_URL;
  },
  get BILLING_GRACE_DAYS(): number {
    return parseIntOrThrow("BILLING_GRACE_DAYS", process.env.BILLING_GRACE_DAYS, 3, 0);
  },
  get BILLING_ENFORCE(): boolean {
    return toBool(process.env.BILLING_ENFORCE) ?? false;
  },
  get CORS_ORIGIN(): string | undefined {
    return process.env.CORS_ORIGIN || undefined;
  },
  get APP_URL(): string {
    const val = process.env.APP_URL;
    if (val) return val.replace(/\/$/, "");
    if (!process.env.NODE_ENV || process.env.NODE_ENV === "development") return "https://app.lnkify.io";
    throw new Error("APP_URL is required in production");
  },
  // Public origin where short links resolve (the apex). Used to build absolute
  // short URLs (e.g. QR codes) for links on the default domain.
  get PUBLIC_BASE_URL(): string {
    const val = process.env.PUBLIC_BASE_URL;
    if (val) return val.replace(/\/$/, "");
    if (!process.env.NODE_ENV || process.env.NODE_ENV === "development") return "https://lnkify.io";
    throw new Error("PUBLIC_BASE_URL is required in production");
  },
  // Public origin of the remote MCP server (advertised in llms.txt), trailing slash.
  get MCP_PUBLIC_URL(): string {
    const val = process.env.MCP_PUBLIC_URL;
    if (val) return `${val.replace(/\/$/, "")}/`;
    if (!process.env.NODE_ENV || process.env.NODE_ENV === "development") return "https://mcp.lnkify.io/";
    throw new Error("MCP_PUBLIC_URL is required in production");
  },
  get DIRECT_URL(): string | undefined {
    return process.env.DIRECT_URL;
  },
  // Public docs origin (advertised in llms.txt).
  // Shared secret Caddy sends as X-Tls-Check-Secret header when asking
  // /internal/tls-check for on-demand TLS. If set, the endpoint rejects
  // requests without a matching header — fail-closed for the edge proxy.
  get CADDY_TLS_CHECK_SECRET(): string | undefined {
    return process.env.CADDY_TLS_CHECK_SECRET;
  },

  get DOCS_URL(): string {
    const val = process.env.DOCS_URL;
    if (val) return val.replace(/\/$/, "");
    if (!process.env.NODE_ENV || process.env.NODE_ENV === "development") return "https://docs.lnkify.io";
    throw new Error("DOCS_URL is required in production");
  },
};

// Eagerly evaluate the security-critical secrets at boot so a missing or weak
// value fails fast at startup rather than lazily on the first auth request.
// Each getter throws its own specific error on a missing/short value (see the
// getters above), so simply touching them here is the validation — there is no
// separate truthiness check to make, since a getter never returns a falsy value.
export function validateStartupEnv(): void {
  void env.JWT_SECRET;
  void env.APIKEY_PEPPER;
  void env.DATABASE_URL;
  void env.APP_URL;
  void env.PUBLIC_BASE_URL;
  void env.MCP_PUBLIC_URL;
  void env.DOCS_URL;
  void env.DIRECT_URL;
}
