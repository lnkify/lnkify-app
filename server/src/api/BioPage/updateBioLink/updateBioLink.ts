import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { Prisma } from "@prisma/client";
import { bioLinkUrlSchema, parseOrThrow } from "../../../validation";

const resolvers: Resolvers<Context> = {
  Mutation: {
    updateBioLink: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const bioLink = await ctx.prisma.bioLink.findUnique({
        where: { id: args.id },
        include: { bioPage: true },
      });
      if (!bioLink || bioLink.bioPage.userId !== userId) throw new Error("Not found");

      const data: Prisma.BioLinkUpdateInput = {};
      if (args.input.label !== undefined && args.input.label !== null) data.label = args.input.label;
      if (args.input.url !== undefined && args.input.url !== null) {
        data.url = parseOrThrow(bioLinkUrlSchema, args.input.url);
      }
      if (args.input.order !== undefined && args.input.order !== null) data.order = args.input.order;

      return ctx.prisma.bioLink.update({
        where: { id: args.id },
        data,
      });
    },
  },
};
export default resolvers;
