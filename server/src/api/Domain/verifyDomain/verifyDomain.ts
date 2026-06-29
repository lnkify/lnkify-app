import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { promises as dns } from "dns";
import { loadSubscription, entitlementsOf } from "../../../billing/quota";

const resolvers: Resolvers<Context> = {
  Mutation: {
    verifyDomain: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const domain = await ctx.prisma.domain.findUnique({ where: { id: args.id } });
      if (!domain) throw new Error("Domain not found");
      if (domain.userId !== userId) throw new Error("Not authorized");
      if (domain.verified) return domain;

      const sub = await loadSubscription(ctx.prisma, userId);
      const ent = entitlementsOf(sub);
      const count = await ctx.prisma.domain.count({ where: { userId } });
      if (count >= ent.customDomains) {
        throw new Error(`Custom domain limit reached (${ent.customDomains}).`);
      }

      try {
        const records = await dns.resolveTxt(`_lnkify-verify.${domain.hostname}`);
        const found = records.some(record => record.join("") === domain.txtToken);

        if (found) {
          const updated = await ctx.prisma.domain.update({
            where: { id: domain.id },
            data: {
              verified: true,
              verifiedAt: new Date(),
              sslStatus: "active",
            },
          });
          return updated;
        }

        throw new Error("Verification failed: TXT record not found. Add a TXT record for _lnkify-verify." + domain.hostname + " with value: " + domain.txtToken);
      } catch (err) {
        if (err instanceof Error && err.message.startsWith("Verification failed")) {
          throw err;
        }
        throw new Error("DNS lookup failed. Ensure the TXT record is set and DNS has propagated.");
      }
    },
  },
};
export default resolvers;
