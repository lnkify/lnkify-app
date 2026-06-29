import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Mutation: {
    deleteBioPage: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const bioPage = await ctx.prisma.bioPage.findUnique({ where: { id: args.id } });
      if (!bioPage || bioPage.userId !== userId) throw new Error("Not found");

      await ctx.prisma.bioPage.delete({ where: { id: args.id } });
      return true;
    },
  },
};
export default resolvers;
