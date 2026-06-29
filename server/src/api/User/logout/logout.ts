import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { revokeToken } from "../../../utils/tokenBlocklist";

const resolvers: Resolvers<Context> = {
  Mutation: {
    logout: async (_parent, _args, ctx) => {
      // Idempotent: only JWT callers carry a jti. API-key or unauthenticated
      // callers have nothing to revoke, so we return false without throwing.
      if (typeof ctx.jti === "string" && ctx.jti.length > 0) {
        await revokeToken(ctx.jti);
        return true;
      }
      return false;
    },
  },
};

export default resolvers;
