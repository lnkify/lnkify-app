import type { Context } from "../../../../context";
import type { Resolvers } from "../../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  lnkify: {
    domain: async (parent, _args, ctx) => {
      if (!parent.domainId) return null;
      return ctx.prisma.domain.findUnique({ where: { id: parent.domainId } });
    },
  },
};
export default resolvers;
