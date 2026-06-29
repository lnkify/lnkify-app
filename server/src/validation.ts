import { z, ZodError, type ZodType } from "zod";

// Parse with a schema, surfacing the first validation message as a plain Error
// (GraphQL/MCP resolvers want a user-facing message, not a ZodError dump). This
// replaces the try/catch+instanceof block that was copy-pasted across resolvers.
export function parseOrThrow<T>(schema: ZodType<T>, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (e) {
    if (e instanceof ZodError) throw new Error(e.errors[0]!.message);
    throw e;
  }
}

export const targetUrlSchema = z.string()
  .min(1, "Target URL is required")
  .max(2048, "Target URL must be at most 2048 characters")
  .url("Target must be a valid URL")
  .refine(
    (url) => /^https?:\/\//i.test(url),
    { message: "Only http and https URLs are allowed" },
  );

const SLUG_REGEX = /^[A-Za-z0-9_-]+$/;
const RESERVED_SLUGS = new Set([
  "graphql", "manage", "mcp", "llms.txt", "llms-full.txt",
  "healthz", "readyz", "robots.txt", "favicon.ico", "assets",
  "api", "admin", "login", "signup", "dashboard", "docs", "blog",
  "static", "public", "dist", "build", "src",
]);

export const customSlugSchema = z.string()
  .min(1, "Slug must not be empty")
  .max(100, "Slug must be at most 100 characters")
  .regex(SLUG_REGEX, "Slug may only contain letters, numbers, hyphens, and underscores")
  .refine(
    (slug) => !RESERVED_SLUGS.has(slug.toLowerCase()),
    { message: "This slug is reserved and cannot be used" },
  );

// Bio-page slugs share the same reserved-word list and length cap as short-link
// slugs, but use a stricter lowercase-only charset (bio URLs are lowercased).
// Defined once so a future RESERVED_SLUGS addition applies to every slug path.
const BIO_SLUG_REGEX = /^[a-z0-9-]+$/;
export const bioPageSlugSchema = z.string()
  .min(1, "Slug must not be empty")
  .max(100, "Slug must be at most 100 characters")
  .regex(BIO_SLUG_REGEX, "Slug must contain only lowercase alphanumeric characters and hyphens")
  .refine(
    (slug) => !RESERVED_SLUGS.has(slug.toLowerCase()),
    { message: "This slug is reserved and cannot be used" },
  );

// Bio-page link targets. Unlike short-link targets (http/https only), bio links
// may also be mailto: — matching the bio renderer's safeHref allow-list. Every
// other scheme (javascript:, data:, etc.) is rejected to prevent stored XSS /
// phishing.
export const bioLinkUrlSchema = z.string()
  .min(1, "Link URL is required")
  .max(2048, "Link URL must be at most 2048 characters")
  .refine((u) => {
    try {
      const proto = new URL(u).protocol.toLowerCase();
      return proto === "http:" || proto === "https:" || proto === "mailto:";
    } catch {
      return false;
    }
  }, { message: "Link must be an http(s) or mailto URL" });

// User-facing auth input. Email is normalized (trim + lowercase) so lookups and
// the unique constraint are case-insensitive; password policy is enforced
// centrally so signup and resetPassword stay consistent.
export const emailSchema = z.string()
  .trim()
  .toLowerCase()
  .email("A valid email address is required");

export const nameSchema = z.string()
  .trim()
  .min(1, "Name is required")
  .max(100, "Name must be at most 100 characters");

export const passwordSchema = z.string()
  .min(8, "The password must be at least 8 characters long")
  .max(200, "The password must be at most 200 characters")
  .regex(/\d/, "The password must contain at least one number")
  .regex(/[A-Za-z]/, "The password must contain at least one letter");

/**
 * Decision (P1.9): Anonymous link creation is kept public by default for
 * backward compatibility.  Operators can opt in to required authentication by
 * setting REQUIRE_AUTH_FOR_CREATE=true.  The flag is checked in the GraphQL
 * single-create resolver, the bulk-create resolver, and the MCP create_lnkify
 * tool.
 */
