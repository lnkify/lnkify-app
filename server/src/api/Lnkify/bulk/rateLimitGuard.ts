import type { Context } from "../../../context";
import { env } from "../../../utils/env";

const BULK_RATE_LIMIT = env.RATELIMIT_BULK_PER_MIN;
const BULK_WINDOW_MS = 60000;

export async function rateLimitGuard(ctx: Context): Promise<void> {
  const bucketKey = ctx.apiKeyId
    ? `key:${ctx.apiKeyId}`
    : ctx.userId
      ? `user:${ctx.userId}`
      : "anonymous:bulk";
  const result = await ctx.rateLimitStore.hit(bucketKey, BULK_RATE_LIMIT, BULK_WINDOW_MS);
  if (!result.allowed) {
    throw new Error("Rate limit exceeded for bulk operations. Please try again later.");
  }
}
