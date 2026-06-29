import type { Context } from "../../context";
import type { Resolvers } from "../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Query: {
    getApiKeys: async (_, _args, ctx) => {
      const userId = ctx.getUserId(ctx)!;

      const keys = await ctx.prisma.apiKey.findMany({
        where: { userId, revokedAt: null },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          label: true,
          prefix: true,
          last4: true,
          lastUsedAt: true,
          expiresAt: true,
          createdAt: true,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-return
      return keys as any;
    },
  },
};

export default resolvers;
