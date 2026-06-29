import Stripe from "stripe";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { getStripe } from "../../../billing/stripe";
import { BILLING_PLANS } from "../../../billing/prices";
import { env } from "../../../utils/env";

const resolvers: Resolvers<Context> = {
  Mutation: {
    createCheckoutSession: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      // Only allow checkout against our own configured subscription prices —
      // an arbitrary priceId could subscribe the user to any Stripe price.
      const allowedPriceIds = new Set(
        BILLING_PLANS.map((p) => p.priceId).filter((id): id is string => !!id),
      );
      if (!allowedPriceIds.has(args.priceId)) {
        throw new Error("Unknown or unavailable plan price");
      }

      const stripe = getStripe();
      if (!stripe) throw new Error("Billing is not configured");

      let customerId: string;
      const sub = await ctx.prisma.subscription.findUnique({ where: { userId } });
      if (sub?.stripeCustomerId) {
        customerId = sub.stripeCustomerId;
      } else {
        const user = await ctx.prisma.user.findUnique({ where: { id: userId } });
        if (!user) throw new Error("User not found");

        const customer = await stripe.customers.create(
          {
            email: user.email,
            metadata: { userId },
          },
          { idempotencyKey: `customer:${userId}` },
        );
        customerId = customer.id;

        await ctx.prisma.subscription.upsert({
          where: { userId },
          update: { stripeCustomerId: customer.id },
          create: { userId, stripeCustomerId: customer.id, plan: "FREE", status: "ACTIVE" },
        });
      }

      const sessionParams: Stripe.Checkout.SessionCreateParams = {
        customer: customerId,
        client_reference_id: userId,
        mode: "subscription",
        line_items: [{ price: args.priceId, quantity: 1 }],
        subscription_data: {
          metadata: { userId },
        },
        customer_update: { address: "auto" },
        success_url: env.BILLING_SUCCESS_URL || `${env.APP_URL}/dash?billing=success`,
        cancel_url: env.BILLING_CANCEL_URL || `${env.APP_URL}/dash?billing=canceled`,
      };

      if (env.STRIPE_AUTO_TAX) {
        sessionParams.automatic_tax = { enabled: true };
      }

      if (!sub?.hasPaid && !sub?.hasTrialed) {
        await ctx.prisma.subscription.update({
          where: { userId },
          data: { hasTrialed: true },
        });
        sessionParams.subscription_data!.trial_period_days = 7;
      }

      const session = await stripe.checkout.sessions.create(sessionParams);

      if (!session.url) {
        throw new Error("Stripe did not return a checkout URL. Please try again.");
      }
      return { url: session.url };
    },
  },
};
export default resolvers;
