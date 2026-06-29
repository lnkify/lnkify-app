import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { createRandomLnkify, isDuplicateLnkify } from "../../../helpers";
import { rateLimitGuard } from "./rateLimitGuard";
import { env } from "../../../utils/env";
import { targetUrlSchema, customSlugSchema } from "../../../validation";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { fireEvent } from "../../../utils/webhookDelivery";
import { parseRules } from "../lnkify/ext/rules";
import { reserveQuota, releaseQuota, loadSubscription, isBillingEnforce, QuotaExceededError, proactiveRefill } from "../../../billing/quota";
import { getRedis } from "../../../utils/redis";
import { mapWithConcurrency, BULK_CONCURRENCY } from "../../../utils/concurrency";

const BULK_MAX_ITEMS = env.BULK_MAX_ITEMS;

const resolvers: Resolvers<Context> = {
  Mutation: {
    createLnkifies: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx, !env.REQUIRE_AUTH_FOR_CREATE);

      if (env.REQUIRE_AUTH_FOR_CREATE && !userId) {
        throw new Error("You need to be authenticated.");
      }

      if (args.inputs.length > BULK_MAX_ITEMS) {
        throw new Error(`Batch too large. Maximum is ${BULK_MAX_ITEMS} items per call.`);
      }

      await rateLimitGuard(ctx);

      if (isBillingEnforce() && userId) {
        let subscription = await loadSubscription(ctx.prisma, userId);
        if (!subscription) {
          await ctx.prisma.subscription.create({
            data: { userId, plan: "FREE", status: "ACTIVE", anchorDay: Math.min(new Date().getUTCDate(), 28) },
          }).catch(() => {});
          subscription = await loadSubscription(ctx.prisma, userId);
        }
        if (subscription) {
          const redis = await getRedis();
          const result = await reserveQuota(ctx.prisma, redis, subscription, args.inputs.length);
          if (!result.allowed) {
            throw new QuotaExceededError(`Monthly link limit reached. Need ${args.inputs.length}, have ${result.allowance - result.used}.`);
          }
        }
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let results: any;

      try {
        results = await mapWithConcurrency(args.inputs, BULK_CONCURRENCY, async (input, index) => {
          try {
            targetUrlSchema.parse(input.target);
          } catch (e) {
            const message = e instanceof ZodError ? e.errors[0]!.message : "Invalid target URL";
            return { index, ok: false, error: message };
          }

          try {
            if (input.lnkify) {
              customSlugSchema.parse(input.lnkify);
            }
          } catch (e) {
            const message = e instanceof ZodError ? e.errors[0]!.message : "Invalid slug";
            return { index, ok: false, error: message };
          }

          let parsedRules: ReturnType<typeof parseRules> | null = null;
          if (input.rules && input.rules.length > 0) {
            try {
              parsedRules = parseRules(input.rules);
            } catch (e) {
              const message = e instanceof ZodError ? e.errors[0]!.message : "Invalid rules";
              return { index, ok: false, error: message };
            }
          }

          try {
            if (input.domainId) {
              const domain = await ctx.prisma.domain.findUnique({ where: { id: input.domainId } });
              if (!domain || domain.userId !== userId) {
                return { index, ok: false, error: "Domain not found or not owned by you" };
              }
              if (!domain.verified) {
                return { index, ok: false, error: "Domain must be verified before linking" };
              }
            }

            let lnkifySlug: string;
            if (input.lnkify) {
              lnkifySlug = input.lnkify;
              if (await isDuplicateLnkify(ctx.prisma, lnkifySlug, input.domainId ?? null)) {
                return { index, ok: false, error: "The custom backhalf already exists, try a different one." };
              }
            } else {
              lnkifySlug = await createRandomLnkify(ctx.prisma, 7, input.domainId ?? null);
            }

            try {
              const lnkify = await ctx.prisma.lnkify.create({
                data: {
                  lnkify: lnkifySlug,
                  target: input.target,
                  userId,
                  title: input.title ?? null,
                  enableTracking: input.enableTracking ?? false,
                  ...(input.domainId ? { domainId: input.domainId } : {}),
                  ...(userId && parsedRules ? { rules: parsedRules } : {}),
                },
              });
              if (userId) {
                fireEvent(ctx.prisma, userId, "link.created", {
                  id: lnkify.id,
                  slug: lnkify.lnkify,
                  target: lnkify.target,
                }).catch(() => {});
              }
              return { index, ok: true, lnkify };
            } catch (err: unknown) {
              if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
                return { index, ok: false, error: "The custom backhalf already exists, try a different one." };
              }
              throw err;
            }
          } catch (err: unknown) {
            const message = err instanceof Error ? err.message : "Unknown error";
            return { index, ok: false, error: message };
          }
        });
      } finally {
        if (isBillingEnforce() && userId) {
          const subscription = await loadSubscription(ctx.prisma, userId);
          if (subscription) {
            const redis = await getRedis();
            const failedCount = results ? (results as Array<{ ok: boolean }>).filter((r) => !r.ok).length : args.inputs.length;
            if (failedCount > 0) {
              await releaseQuota(ctx.prisma, redis, subscription, failedCount).catch(() => {});
            }
            await proactiveRefill(ctx.prisma, redis, subscription).catch(() => {});
          }
        }
      }

      // eslint-disable-next-line @typescript-eslint/no-unsafe-return
      return results;
    },
  },
};

export default resolvers;
