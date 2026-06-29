import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Mutation: {
    deleteDomain: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const domain = await ctx.prisma.domain.findUnique({ where: { id: args.id } });
      if (!domain) throw new Error("Domain not found");
      if (domain.userId !== userId) throw new Error("Not authorized");

      await ctx.prisma.domain.delete({ where: { id: args.id } });

      return true;
    },
  },
};
export default resolvers;
