import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { Prisma } from "@prisma/client";
import { rateLimitGuard } from "./rateLimitGuard";
import { env } from "../../../utils/env";
import { slugCache } from "../../../utils/slugCache";
import { targetUrlSchema } from "../../../validation";
import { parseRules } from "../lnkify/ext/rules";
import { mapWithConcurrency, BULK_CONCURRENCY } from "../../../utils/concurrency";

const BULK_MAX_ITEMS = env.BULK_MAX_ITEMS;

const resolvers: Resolvers<Context> = {
  Mutation: {
    updateLnkifies: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx)!;

      if (args.inputs.length > BULK_MAX_ITEMS) {
        throw new Error(`Batch too large. Maximum is ${BULK_MAX_ITEMS} items per call.`);
      }

      await rateLimitGuard(ctx);

      const results = await mapWithConcurrency(args.inputs, BULK_CONCURRENCY, async (input, index) => {
        try {
          const data: Prisma.LnkifyUpdateManyMutationInput = {};
          if (input.target !== undefined && input.target !== null) {
            targetUrlSchema.parse(input.target);
            data.target = input.target;
          }
          if (input.title !== undefined && input.title !== null) data.title = input.title;
          if (input.enableTracking !== undefined && input.enableTracking !== null) data.enableTracking = input.enableTracking;
          if (input.rules !== undefined && input.rules !== null) {
            data.rules = parseRules(input.rules);
          }

          if (Object.keys(data).length === 0) {
            return { index, ok: false, error: "No fields to update" };
          }

          const result = await ctx.prisma.lnkify.updateMany({
            where: { id: input.id, userId },
            data,
          });

          if (result.count === 0) {
            return { index, ok: false, error: "not found" };
          }

          const lnkify = await ctx.prisma.lnkify.findUnique({ where: { id: input.id } });
          if (!lnkify) {
            return { index, ok: false, error: "not found" };
          }

          slugCache.deleteBySlug(lnkify.lnkify);

          return { index, ok: true, lnkify };
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "Unknown error";
          return { index, ok: false, error: message };
        }
      });

      return results;
    },
  },
};

export default resolvers;
