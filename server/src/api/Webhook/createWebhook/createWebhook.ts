import type { PrismaClient } from "@prisma/client";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import crypto from "crypto";
import { validateWebhookUrl } from "../../../utils/webhookDelivery";
import { loadSubscription, entitlementsOf } from "../../../billing/quota";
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
    createWebhook: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const ent = entitlementsOf(await loadSubscription(ctx.prisma, userId));
      const count = await ctx.prisma.webhook.count({ where: { userId } });
      if (count >= ent.maxWebhooks) {
        throw new Error(`Webhook limit reached (${ent.maxWebhooks}). Upgrade to add more.`);
      }

      validateWebhookUrl(args.input.url);

      const secret = crypto.randomBytes(32).toString("hex");

      const webhook = await ctx.prisma.webhook.create({
        data: {
          userId,
          url: args.input.url,
          events: args.input.events,
          secret,
        },
      });

      // The slugCache stores a `hasWebhooks` hint per entry. When the set of
      // enabled webhooks changes, every cached entry for this user must be
      // invalidated so the hint is recomputed on the next redirect.
      invalidateUserSlugs(ctx.prisma, userId).catch(() => {});

      return webhook;
    },
  },
};
export default resolvers;
