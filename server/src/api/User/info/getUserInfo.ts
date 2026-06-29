import type { User } from "@prisma/client";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Query: {
    getUserInfo: async (_parent, _args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Not authenticated");

      const user = await ctx.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          name: true,
          tokenVersion: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      if (!user) throw new Error("User not found");

      // The generated resolver type expects the full Prisma User model
      // (including `password`), but we omit it from the database query for
      // defense-in-depth. The `password` field is never serialised by GraphQL.
      return user as User;
    },
  },
};

export default resolvers;
