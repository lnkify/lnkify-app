import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { bioLinkUrlSchema, parseOrThrow } from "../../../validation";

const resolvers: Resolvers<Context> = {
  Mutation: {
    addBioLink: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const url = parseOrThrow(bioLinkUrlSchema, args.input.url);

      const bioPage = await ctx.prisma.bioPage.findUnique({ where: { id: args.bioPageId } });
      if (!bioPage || bioPage.userId !== userId) throw new Error("Not found");

      return ctx.prisma.bioLink.create({
        data: {
          bioPageId: args.bioPageId,
          label: args.input.label ?? null,
          url,
          order: args.input.order ?? 0,
        },
      });
    },
  },
};
export default resolvers;
