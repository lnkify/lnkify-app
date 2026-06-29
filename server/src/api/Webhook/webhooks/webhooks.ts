import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Query: {
    webhooks: async (_, _args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");
      return ctx.prisma.webhook.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
    },
    webhookDeliveries: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");
      const webhook = await ctx.prisma.webhook.findUnique({ where: { id: args.webhookId } });
      if (!webhook || webhook.userId !== userId) throw new Error("Not found");
      return ctx.prisma.webhookDelivery.findMany({
        where: { webhookId: args.webhookId },
        orderBy: { createdAt: "desc" },
        take: 50,
      });
    },
  },
};
export default resolvers;
