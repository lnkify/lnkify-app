import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { loadSubscription, entitlementsOf } from "../../../billing/quota";
import { bioPageSlugSchema, parseOrThrow } from "../../../validation";

const resolvers: Resolvers<Context> = {
  Mutation: {
    createBioPage: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const slug = parseOrThrow(bioPageSlugSchema, args.input.slug);

      // A missing subscription row means Free entitlements, not an unlimited
      // bypass (Free still allows 1 bio page).
      const ent = entitlementsOf(await loadSubscription(ctx.prisma, userId));
      const count = await ctx.prisma.bioPage.count({ where: { userId } });
      if (count >= ent.maxBioPages) {
        throw new Error(`Bio page limit reached (${ent.maxBioPages}). Upgrade to add more.`);
      }

      return ctx.prisma.bioPage.create({
        data: {
          userId,
          slug,
          theme: args.input.theme ?? null,
          title: args.input.title ?? null,
        },
        include: { links: true },
      });
    },
  },
};
export default resolvers;
