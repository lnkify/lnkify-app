import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Mutation: {
    deleteBioLink: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const bioLink = await ctx.prisma.bioLink.findUnique({
        where: { id: args.id },
        include: { bioPage: true },
      });
      if (!bioLink || bioLink.bioPage.userId !== userId) throw new Error("Not found");

      await ctx.prisma.bioLink.delete({ where: { id: args.id } });
      return true;
    },
  },
};
export default resolvers;
