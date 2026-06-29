import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Query: {
    domains: async (_, _args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      return ctx.prisma.domain.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
      });
    },
  },
};
export default resolvers;
