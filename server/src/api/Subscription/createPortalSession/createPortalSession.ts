import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { getStripe, getLnkifyPortalConfigId } from "../../../billing/stripe";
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

      // Explicitly use the stripe:sync-managed configuration (plan switching
      // with proration, cancel-at-period-end). Without it, accounts that never
      // saved Dashboard portal settings have no default and sessions.create
      // throws. Falls back to the account default when none is found.
      const configuration = await getLnkifyPortalConfigId(stripe);
      const session = await stripe.billingPortal.sessions.create({
        customer: sub.stripeCustomerId,
        return_url: env.BILLING_SUCCESS_URL || `${env.APP_URL}/dash`,
        ...(configuration ? { configuration } : {}),
      });

      if (!session.url) throw new Error("Stripe did not return a portal URL");
      return { url: session.url };
    },
  },
};
export default resolvers;
