import { Prisma } from "@prisma/client";
import type { Context } from "../../context";
import type { Resolvers } from "../../__generated__/resolvers";
import { generateApiKey } from "../../utils/apiKey";
import { rateLimitGuard } from "../Lnkify/bulk/rateLimitGuard";
import { isBillingEnforce } from "../../billing/quota";
import { FeatureNotInPlanError } from "../../billing/entitlements";
import { env } from "../../utils/env";

const resolvers: Resolvers<Context> = {
  Mutation: {
    createApiKey: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx)!;

      if (isBillingEnforce() && (!ctx.entitlements || !ctx.entitlements.apiAccess)) {
        throw new FeatureNotInPlanError(`API access requires Starter or Pro plan. Upgrade at ${env.APP_URL}/dash/billing`);
      }
      if (!args.label || args.label.trim().length === 0) throw new Error("Label is required");

      const activeCount = await ctx.prisma.apiKey.count({
        where: { userId, revokedAt: null },
      });
      if (activeCount >= 12) {
        throw new Error("Maximum of 12 active API keys reached; revoke one first");
      }

      await rateLimitGuard(ctx);

      const now = Date.now();
      const maxTtlMs = env.APIKEY_MAX_TTL_DAYS * 24 * 60 * 60 * 1000;
      let expiresAt: Date;
      if (args.expiresAt) {
        const requested = new Date(args.expiresAt);
        if (Number.isNaN(requested.getTime())) {
          throw new Error("expiresAt is not a valid date");
        }
        if (requested.getTime() <= now) {
          throw new Error("expiresAt must be in the future");
        }
        if (requested.getTime() > now + maxTtlMs) {
          throw new Error(`expiresAt must be within ${env.APIKEY_MAX_TTL_DAYS} days`);
        }
        expiresAt = requested;
      } else {
        expiresAt = new Date(now + env.APIKEY_MAX_TTL_DAYS * 24 * 60 * 60 * 1000);
      }

      // Retry once on the astronomically-unlikely hashedKey unique-constraint
      // collision (Prisma P2002) with a fresh secret.
      for (let attempt = 0; attempt < 2; attempt++) {
        const { secret, hashedKey, prefix, last4 } = generateApiKey();
        try {
          const apiKey = await ctx.prisma.apiKey.create({
            data: {
              userId,
              label: args.label.trim(),
              hashedKey,
              prefix,
              last4,
              expiresAt,
            },
          });
          return { apiKey, secret };
        } catch (err: unknown) {
          const isCollision =
            err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
          if (attempt === 0 && isCollision) continue;
          throw err;
        }
      }

      // Unreachable: the loop either returns or throws above.
      throw new Error("Failed to create API key after retry");
    },
  },
};

export default resolvers;
