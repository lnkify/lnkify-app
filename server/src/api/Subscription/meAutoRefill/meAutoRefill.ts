import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Query: {
    meAutoRefill: async (_, _args, ctx) => {
      const userId = ctx.getUserId(ctx, false);
      if (!userId) return null;
      const sub = await ctx.prisma.subscription.findUnique({ where: { userId } });
      if (!sub) return null;
      return ctx.prisma.autoRefillSetting.findUnique({ where: { subscriptionId: sub.id } });
    },
  },
};
export default resolvers;
