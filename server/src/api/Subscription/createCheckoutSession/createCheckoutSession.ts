import Stripe from "stripe";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { getStripe } from "../../../billing/stripe";
import { getAllowedPriceIds } from "../../../billing/pricingCache";
import { env } from "../../../utils/env";

const resolvers: Resolvers<Context> = {
  Mutation: {
    createCheckoutSession: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      // Only allow checkout against our own configured subscription prices —
      // an arbitrary priceId could subscribe the user to any Stripe price.
      const allowedPriceIds = getAllowedPriceIds();
      if (!allowedPriceIds.has(args.priceId)) {
        throw new Error("Unknown or unavailable plan price");
      }

      const stripe = getStripe();
      if (!stripe) throw new Error("Billing is not configured");

      let customerId: string;
      const sub = await ctx.prisma.subscription.findUnique({ where: { userId } });

      // Refuse a second checkout for an already-subscribed user. A fresh
      // Checkout session would create a SECOND Stripe subscription and
      // double-bill. Plan/interval changes must go through the billing portal
      // (proration-aware). This server throw backstops the dashboard UX.
      // UNPAID and PAUSED are live, recoverable Stripe subscriptions too — a
      // dunning recovery would otherwise reactivate the first alongside a new
      // second one.
      const LIVE_STATUSES = new Set(["ACTIVE", "TRIALING", "PAST_DUE", "UNPAID", "PAUSED"]);
      const alreadySubscribedError = new Error(
        "You already have a subscription — use the billing portal to change plans.",
      );
      if (sub?.stripeSubscriptionId && LIVE_STATUSES.has(sub.status)) {
        throw alreadySubscribedError;
      }

      // The local row is populated asynchronously by the webhook, so it is
      // blind during webhook lag right after a completed checkout. When the
      // customer already exists but the local row shows no live subscription,
      // ask Stripe directly before selling a second one.
      if (sub?.stripeCustomerId && !sub.stripeSubscriptionId) {
        const live = await stripe.subscriptions.list({
          customer: sub.stripeCustomerId,
          status: "all",
          limit: 10,
        });
        const LIVE_STRIPE = new Set(["active", "trialing", "past_due", "unpaid", "paused"]);
        if (live.data.some((s) => LIVE_STRIPE.has(s.status))) {
          throw alreadySubscribedError;
        }
      }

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

      // Offer the trial to anyone who hasn't paid or trialed. Do NOT mark
      // hasTrialed here — that would burn the trial on an abandoned checkout.
      // The webhook sets hasTrialed:true on checkout.session.completed, i.e.
      // only when the trial is actually consumed.
      if (!sub?.hasPaid && !sub?.hasTrialed) {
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
