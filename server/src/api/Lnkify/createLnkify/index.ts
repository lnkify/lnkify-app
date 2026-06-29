import { createRandomLnkify, isDuplicateLnkify } from "../../../helpers";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { Prisma } from "@prisma/client";
import { targetUrlSchema, customSlugSchema, parseOrThrow } from "../../../validation";
import { env } from "../../../utils/env";
import { ZodError } from "zod";
import { reserveQuota, releaseQuota, loadSubscription, isBillingEnforce, QuotaExceededError, proactiveRefill } from "../../../billing/quota";
import { getRedis } from "../../../utils/redis";
import { fireEvent } from "../../../utils/webhookDelivery";
import { parseRules } from "../lnkify/ext/rules";

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

const resolvers: Resolvers<Context> = {
  Mutation: {
    createLnkify: async (_, args, ctx) => {
      const { prisma } = ctx;
      const { title, target, enableTracking, domainId, rules } = args;

      parseOrThrow(targetUrlSchema, target);

      let parsedRules: ReturnType<typeof parseRules> | null = null;
      if (rules && rules.length > 0) {
        try {
          parsedRules = parseRules(rules);
        } catch (e) {
          if (e instanceof ZodError) {
            throw new Error(e.errors[0]!.message);
          }
          throw e;
        }
      }

      const userId = env.REQUIRE_AUTH_FOR_CREATE
        ? ctx.getUserId(ctx)
        : ctx.getUserId(ctx, false);

      if (domainId) {
        const domain = await ctx.prisma.domain.findUnique({ where: { id: domainId } });
        if (!domain || domain.userId !== userId) {
          throw new Error("Domain not found or not owned by you");
        }
        if (!domain.verified) {
          throw new Error("Domain must be verified before linking");
        }
      }

      let lnkify: string;
      if (args.lnkify) {
        lnkify = args.lnkify;
        parseOrThrow(customSlugSchema, lnkify);
        if (await isDuplicateLnkify(prisma, lnkify, domainId ?? null)) {
          throw new Error("The custom backhalf already exists, try a different one.");
        }
      } else {
        lnkify = await createRandomLnkify(prisma, 7, domainId ?? null);
      }

      const data: Prisma.LnkifyUncheckedCreateInput = {
        lnkify,
        target,
        userId,
        title: userId ? (title ?? null) : null,
        enableTracking: userId ? (enableTracking ?? false) : false,
        ...(domainId ? { domainId } : {}),
        ...(userId && parsedRules ? { rules: parsedRules } : {}),
      };

      // Load the subscription once and reuse it for reserve, release, and refill
      // below — avoids re-querying the same row 2-3× per create.
      let quotaReserved = false;
      let subscription: Awaited<ReturnType<typeof loadSubscription>> = null;
      if (isBillingEnforce() && userId) {
        subscription = await loadSubscription(ctx.prisma, userId);
        if (!subscription) {
          await ctx.prisma.subscription.create({
            data: { userId, plan: "FREE", status: "ACTIVE", anchorDay: Math.min(new Date().getUTCDate(), 28) },
          }).catch(() => {});
          subscription = await loadSubscription(ctx.prisma, userId);
        }
        if (subscription) {
          const redis = await getRedis();
          const result = await reserveQuota(ctx.prisma, redis, subscription, 1);
          if (!result.allowed) {
            throw new QuotaExceededError("Monthly link limit reached. Upgrade your plan or enable auto-refill.");
          }
          quotaReserved = true;
        }
      }

      // The unique constraint on (lnkify, domainId) is the authoritative guard
      // against collisions — the earlier isDuplicateLnkify check is only fast
      // UX feedback and races under concurrency. For an auto-generated slug we
      // retry with a fresh slug on collision; a user-chosen slug surfaces the
      // conflict. A generic message avoids leaking unrelated slug existence.
      const isCustomSlug = !!args.lnkify;
      const MAX_SLUG_ATTEMPTS = 5;
      let created: { id: string; lnkify: string } | undefined;
      for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
        try {
          created = await prisma.lnkify.create({ data });
          break;
        } catch (e) {
          const isCollision = isUniqueConstraintError(e);
          if (isCollision && !isCustomSlug && attempt < MAX_SLUG_ATTEMPTS - 1) {
            data.lnkify = await createRandomLnkify(prisma, 7, domainId ?? null);
            continue;
          }
          if (quotaReserved && subscription) {
            const redis = await getRedis();
            await releaseQuota(ctx.prisma, redis, subscription, 1).catch(() => {});
          }
          if (isCollision) {
            throw new Error(isCustomSlug
              ? "The custom backhalf already exists, try a different one."
              : "Could not allocate a unique short link, please retry.");
          }
          throw e;
        }
      }
      if (!created) {
        throw new Error("Could not allocate a unique short link, please retry.");
      }

      if (userId) {
        fireEvent(ctx.prisma, userId, "link.created", { id: created.id, slug: created.lnkify, target }).catch(() => {});
      }

      if (quotaReserved && subscription) {
        const redis = await getRedis();
        await proactiveRefill(ctx.prisma, redis, subscription).catch(() => {});
      }

      return created.lnkify;
    },
  },
};

export default resolvers;
