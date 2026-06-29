import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { getStripe } from "../../../billing/stripe";
import { env } from "../../../utils/env";

const resolvers: Resolvers<Context> = {
  Mutation: {
    createPortalSession: async (_, _args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const stripe = getStripe();
      if (!stripe) throw new Error("Billing is not configured");

      const sub = await ctx.prisma.subscription.findUnique({ where: { userId } });
      if (!sub?.stripeCustomerId) throw new Error("No subscription found");

      const session = await stripe.billingPortal.sessions.create({
        customer: sub.stripeCustomerId,
        return_url: env.BILLING_SUCCESS_URL || `${env.APP_URL}/dash`,
      });

      if (!session.url) throw new Error("Stripe did not return a portal URL");
      return { url: session.url };
    },
  },
};
export default resolvers;
