import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Query: {
    meSub: (_, _args, ctx) => {
      const userId = ctx.getUserId(ctx, false);
      if (!userId) return null;
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return
      return ctx.prisma.subscription.findUnique({
        where: { userId },
        select: {
          id: true,
          plan: true,
          status: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
          cancelAtPeriodEnd: true,
          anchorDay: true,
        },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      }) as any;
    },
  },
};
export default resolvers;
