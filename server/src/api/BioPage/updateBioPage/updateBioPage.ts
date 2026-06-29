import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { Prisma } from "@prisma/client";

const resolvers: Resolvers<Context> = {
  Mutation: {
    updateBioPage: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const bioPage = await ctx.prisma.bioPage.findUnique({ where: { id: args.id } });
      if (!bioPage || bioPage.userId !== userId) throw new Error("Not found");

      const data: Prisma.BioPageUpdateInput = {};
      if (args.input.theme !== undefined && args.input.theme !== null) data.theme = args.input.theme;
      if (args.input.title !== undefined && args.input.title !== null) data.title = args.input.title;

      return ctx.prisma.bioPage.update({
        where: { id: args.id },
        data,
        include: { links: { orderBy: { order: "asc" } } },
      });
    },
  },
};
export default resolvers;
