import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Query: {
    bioPages: async (_, _args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");
      return ctx.prisma.bioPage.findMany({
        where: { userId },
        include: { links: { orderBy: { order: "asc" } } },
        orderBy: { createdAt: "desc" },
      });
    },
    bioPage: async (_, args, ctx) => {
      return ctx.prisma.bioPage.findUnique({
        where: { slug: args.slug },
        include: { links: { orderBy: { order: "asc" } } },
      });
    },
  },
};
export default resolvers;
