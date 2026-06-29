import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const MAX_TAKE = 200;
const DEFAULT_TAKE = 100;

const resolvers: Resolvers<Context> = {
  User: {
    lnkifies: async (parent, args, { prisma }) => {
      // Bound the page size so large accounts can't force an unbounded result
      // set into memory; default to a reasonable page, newest first.
      const take = Math.min(args.take ?? DEFAULT_TAKE, MAX_TAKE);
      const skip = args.skip && args.skip > 0 ? args.skip : 0;
      const lnkifies = await prisma.lnkify.findMany({
        where: { userId: parent.id },
        orderBy: { createdAt: "desc" },
        take,
        skip,
      });
      return lnkifies;
    },
  },
};

export default resolvers;
