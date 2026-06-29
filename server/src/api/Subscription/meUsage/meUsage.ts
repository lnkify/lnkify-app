import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { getEntitlements, getOrCreateUsageMeter } from "../../../billing/quota";

const resolvers: Resolvers<Context> = {
  Query: {
    meUsage: async (_, _args, ctx) => {
      const userId = ctx.getUserId(ctx, false);
      if (!userId) return null;
      const sub = await ctx.prisma.subscription.findUnique({ where: { userId } });
      if (!sub) return null;
      const ent = getEntitlements(sub);
      const meter = await getOrCreateUsageMeter(ctx.prisma, sub.id, sub.anchorDay);
      return {
        periodStart: meter.periodStart.toISOString(),
        periodEnd: meter.periodEnd.toISOString(),
        linksCreated: meter.linksCreated,
        refillLinks: meter.refillLinks,
        allowance: ent.monthlyLinkQuota + meter.refillLinks,
      };
    },
  },
};
export default resolvers;
