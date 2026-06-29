import { z } from "zod";
import parser from "ua-parser-js";

/**
 * Smart-routing rules (P5). A rule redirects matching traffic to an alternate
 * target. Rules are evaluated in order; the first match wins, otherwise the
 * link's default target is used.
 *
 *   - country: matches the visitor's 2-letter country code (best-effort; only
 *     evaluated when a country code is cheaply available — see handleAll).
 *   - device: matches the parsed device type ("mobile" | "tablet" | "desktop").
 *   - time:   matches a server-local hour window "HH-HH" (e.g. "09-17").
 */
export const MAX_RULES = 20;

const ruleTargetSchema = z.string()
  .min(1, "Rule target is required")
  .max(2048, "Rule target must be at most 2048 characters")
  .url("Rule target must be a valid URL")
  .refine((url) => /^https?:\/\//i.test(url), { message: "Rule target must be an http or https URL" });

export const linkRuleSchema = z.object({
  type: z.enum(["country", "device", "time"]),
  value: z.string().min(1, "Rule value is required").max(64, "Rule value too long"),
  target: ruleTargetSchema,
});

export const linkRulesSchema = z.array(linkRuleSchema).max(MAX_RULES, `At most ${MAX_RULES} rules are allowed`);

export type LinkRule = z.infer<typeof linkRuleSchema>;

/**
 * Validate and normalize an unknown rules input (e.g. GraphQL/MCP args) into a
 * typed LinkRule[] suitable for persistence. Throws a ZodError on invalid input.
 */
export function parseRules(input: unknown): LinkRule[] {
  return linkRulesSchema.parse(input);
}

/**
 * Coerce a stored Prisma Json value (unknown) into a typed LinkRule[]. Stored
 * rows are written through parseRules, but the Json column is `unknown` at the
 * type level, so we validate defensively and drop anything malformed.
 */
export function coerceStoredRules(stored: unknown): LinkRule[] {
  if (!Array.isArray(stored)) return [];
  const result = linkRulesSchema.safeParse(stored);
  return result.success ? result.data : [];
}

function deviceType(userAgent: string): "mobile" | "tablet" | "desktop" {
  const t = parser(userAgent).device.type;
  if (t === "mobile") return "mobile";
  if (t === "tablet") return "tablet";
  return "desktop";
}

function matchesTimeWindow(value: string, now: Date): boolean {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(value.trim());
  if (!m) return false;
  const start = Number(m[1]);
  const end = Number(m[2]);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start > 23 || end > 23) return false;
  const hour = now.getHours();
  // Support windows that wrap past midnight (e.g. "22-06").
  return start <= end ? hour >= start && hour < end : hour >= start || hour < end;
}

interface EvalContext {
  userAgent: string;
  countryCode?: string | null;
  now?: Date;
}

export interface RuleMatch {
  index: number;
  target: string;
}

/**
 * Evaluate rules in order against the request context. Returns the first match
 * with its index (used as matchedRuleId) and target, or null if none match.
 * Country rules are best-effort: skipped when no countryCode is available.
 */
export function evaluateRules(rules: LinkRule[], ctx: EvalContext): RuleMatch | null {
  const now = ctx.now ?? new Date();
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i]!;
    let matched = false;
    if (rule.type === "device") {
      matched = deviceType(ctx.userAgent) === rule.value.toLowerCase();
    } else if (rule.type === "time") {
      matched = matchesTimeWindow(rule.value, now);
    } else if (rule.type === "country") {
      if (ctx.countryCode) {
        matched = ctx.countryCode.toUpperCase() === rule.value.toUpperCase();
      }
    }
    if (matched) return { index: i, target: rule.target };
  }
  return null;
}
