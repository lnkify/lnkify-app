import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { nanoid } from "nanoid";
import { entitlementsOf } from "../../../billing/quota";

const resolvers: Resolvers<Context> = {
  Mutation: {
    addDomain: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const hostname = args.hostname.toLowerCase().trim();

      if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(hostname)) {
        throw new Error("Invalid domain hostname");
      }

      // A missing subscription row means Free entitlements (customDomains: 0),
      // not an unlimited bypass.
      const ent = entitlementsOf(await ctx.prisma.subscription.findUnique({ where: { userId } }));
      if (ent.customDomains > 0) {
        const count = await ctx.prisma.domain.count({ where: { userId } });
        if (count >= ent.customDomains) {
          throw new Error(`You've reached the limit of ${ent.customDomains} custom domain(s) for your plan. Upgrade to add more.`);
        }
      } else {
        throw new Error("Custom domains require a paid plan. Upgrade to Starter or Pro.");
      }

      const txtToken = `lnkify-verify=${nanoid(24)}`;

      const domain = await ctx.prisma.domain.create({
        data: {
          userId,
          hostname,
          txtToken,
        },
      });

      return domain;
    },
  },
};
export default resolvers;
