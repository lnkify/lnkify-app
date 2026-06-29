import type { Prisma } from "@prisma/client";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

// Cap how many rows a single page can request so a client can't turn the
// "paginated" query back into an unbounded full-table pull.
const MAX_PAGE_TAKE = 100;

// NOTE: The `contains` + `mode: "insensitive"` filters on `target` and `title`
// cannot use standard B-tree indexes and will trigger sequential scans on large
// tables. For production workloads a trigram index is recommended:
//
//   CREATE EXTENSION IF NOT EXISTS pg_trgm;
//   CREATE INDEX IF NOT EXISTS idx_lnkify_target_trgm ON "Lnkify" USING gin ("target" gin_trgm_ops);
//   CREATE INDEX IF NOT EXISTS idx_lnkify_title_trgm ON "Lnkify" USING gin ("title" gin_trgm_ops);

const resolvers: Resolvers<Context> = {
  Query: {
    lnkifyConnection: async (_parent, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Not authenticated");

      const { prisma } = ctx;
      const take = Math.min(Math.max(args.take ?? 10, 1), MAX_PAGE_TAKE);
      const skip = Math.max(args.skip ?? 0, 0);
      const search = args.search?.trim();
      const where: Prisma.LnkifyWhereInput = {
        userId,
        ...(search
          ? {
              OR: [
                { lnkify: { startsWith: search, mode: "insensitive" } },
                { target: { contains: search, mode: "insensitive" } },
                { title: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      };

      const [items, totalCount] = await Promise.all([
        prisma.lnkify.findMany({ where, orderBy: { createdAt: "desc" }, take, skip }),
        prisma.lnkify.count({ where }),
      ]);

      return { items, totalCount };
    },
    lnkifyAnalytics: async (_parent, _args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Not authenticated");

      const { prisma } = ctx;
      const [totalLinks, trackedLinks, agg, top] = await Promise.all([
        prisma.lnkify.count({ where: { userId } }),
        prisma.lnkify.count({ where: { userId, enableTracking: true } }),
        prisma.lnkify.aggregate({ where: { userId }, _sum: { hitCount: true } }),
        prisma.lnkify.findMany({
          where: { userId },
          orderBy: { hitCount: "desc" },
          take: 8,
          include: { domain: true },
        }),
      ]);

      return {
        totalLinks,
        trackedLinks,
        totalClicks: agg._sum.hitCount ?? 0,
        topLinks: top.map((l) => ({
          id: l.id,
          lnkify: l.lnkify,
          hostname: l.domain?.hostname ?? null,
          hitCount: l.hitCount,
        })),
      };
    },
    getLnkifyInfo: async (_parent, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Not authenticated");

      const { prisma } = ctx;
      const lnkify = await prisma.lnkify.findUnique({ where: { id: args.id } });

      if (!lnkify || lnkify.userId !== userId) {
        throw new Error("Not authenticated to view this lnkify's details");
      }

      return lnkify;
    },
  },
};

export default resolvers;
