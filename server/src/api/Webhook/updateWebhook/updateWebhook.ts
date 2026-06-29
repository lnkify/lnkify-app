import type { PrismaClient } from "@prisma/client";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { validateWebhookUrl } from "../../../utils/webhookDelivery";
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
    updateWebhook: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const webhook = await ctx.prisma.webhook.findUnique({ where: { id: args.id } });
      if (!webhook || webhook.userId !== userId) throw new Error("Not found");

      const data: Record<string, unknown> = {};
      if (args.input.url != null) {
        validateWebhookUrl(args.input.url);
        data.url = args.input.url;
      }
      if (args.input.events != null) {
        data.events = args.input.events;
      }
      if (args.input.enabled != null) {
        data.enabled = args.input.enabled;
      }

      const updated = await ctx.prisma.webhook.update({ where: { id: args.id }, data });

      // The slugCache stores a `hasWebhooks` hint per entry. When the set of
      // enabled webhooks changes, every cached entry for this user must be
      // invalidated so the hint is recomputed on the next redirect.
      invalidateUserSlugs(ctx.prisma, userId).catch(() => {});

      return updated;
    },
  },
};
export default resolvers;
