import type { Context } from "../../context";
import type { Resolvers } from "../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Mutation: {
    revokeApiKey: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx)!;

      await ctx.prisma.apiKey.updateMany({
        where: { id: args.id, userId },
        data: { revokedAt: new Date() },
      });

      return true;
    },
  },
};

export default resolvers;
