import type { PrismaClient } from "@prisma/client";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { slugCache } from "../../../utils/slugCache";

async function invalidateUserSlugs(prisma: PrismaClient, userId: string): Promise<void> {
  const slugs = await prisma.lnkify.findMany({
    where: { userId },
    select: { lnkify: true },
  });
  for (const { lnkify } of slugs) {
    slugCache.deleteBySlug(lnkify);
  }
}

const resolvers: Resolvers<Context> = {
  Mutation: {
    deleteWebhook: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const webhook = await ctx.prisma.webhook.findUnique({ where: { id: args.id } });
      if (!webhook || webhook.userId !== userId) throw new Error("Not found");

      await ctx.prisma.webhook.delete({ where: { id: args.id } });

      // The slugCache stores a `hasWebhooks` hint per entry. When the set of
      // enabled webhooks changes, every cached entry for this user must be
      // invalidated so the hint is recomputed on the next redirect.
      invalidateUserSlugs(ctx.prisma, userId).catch(() => {});

      return true;
    },
  },
};
export default resolvers;
