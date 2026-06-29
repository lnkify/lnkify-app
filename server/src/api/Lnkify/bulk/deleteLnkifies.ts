import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { rateLimitGuard } from "./rateLimitGuard";
import { env } from "../../../utils/env";
import { slugCache } from "../../../utils/slugCache";
import { mapWithConcurrency, BULK_CONCURRENCY } from "../../../utils/concurrency";

const BULK_MAX_ITEMS = env.BULK_MAX_ITEMS;

const resolvers: Resolvers<Context> = {
  Mutation: {
    deleteLnkifies: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx)!;

      if (args.ids.length > BULK_MAX_ITEMS) {
        throw new Error(`Batch too large. Maximum is ${BULK_MAX_ITEMS} items per call.`);
      }

      await rateLimitGuard(ctx);

      const slugsToDelete = await ctx.prisma.lnkify.findMany({
        where: { id: { in: args.ids }, userId },
        select: { id: true, lnkify: true },
      });
      const slugMap = new Map(slugsToDelete.map((l) => [l.id, l.lnkify]));

      const results = await mapWithConcurrency(args.ids, BULK_CONCURRENCY, async (id, index) => {
        try {
          const result = await ctx.prisma.lnkify.deleteMany({
            where: { id, userId },
          });

          if (result.count === 0) {
            return { index, id, ok: false, error: "not found" };
          }

          const slug = slugMap.get(id);
          if (slug) slugCache.deleteBySlug(slug);

          return { index, id, ok: true };
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "Unknown error";
          return { index, id, ok: false, error: message };
        }
      });

      return results;
    },
  },
};

export default resolvers;
