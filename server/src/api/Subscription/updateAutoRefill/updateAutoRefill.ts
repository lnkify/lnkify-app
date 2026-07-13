import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { getStripe } from "../../../billing/stripe";
import { getRefillPack } from "../../../billing/pricingCache";

const resolvers: Resolvers<Context> = {
  Mutation: {
    updateAutoRefill: async (_, args, ctx) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const { input } = args;
      const sub = await ctx.prisma.subscription.findUnique({ where: { userId } });
      if (!sub) throw new Error("No subscription found");

      if (input.enabled && sub.plan === "FREE") {
        throw new Error("Auto-refill requires a paid plan");
      }

      if (input.thresholdPercent !== undefined && input.thresholdPercent !== null) {
        if (typeof input.thresholdPercent !== "number" || !Number.isInteger(input.thresholdPercent)) {
          throw new Error("thresholdPercent must be an integer between 1 and 99");
        }
        if (input.thresholdPercent < 1 || input.thresholdPercent > 99) {
          throw new Error("thresholdPercent must be between 1 and 99");
        }
      }
      if (input.refillPackLinks !== undefined && input.refillPackLinks !== null) {
        if (typeof input.refillPackLinks !== "number" || !Number.isInteger(input.refillPackLinks)) {
          throw new Error("refillPackLinks must be a positive integer");
        }
        if (input.refillPackLinks <= 0) {
          throw new Error("refillPackLinks must be greater than 0");
        }
      }
      if (input.maxMonthlySpend !== undefined && input.maxMonthlySpend !== null) {
        if (typeof input.maxMonthlySpend !== "number" || !Number.isInteger(input.maxMonthlySpend)) {
          throw new Error("maxMonthlySpend must be a non-negative integer");
        }
        if (input.maxMonthlySpend < 0) {
          throw new Error("maxMonthlySpend must be 0 or greater");
        }
      }

      if (input.enabled) {
        if (!sub.stripeCustomerId) {
          throw new Error("Auto-refill requires a saved payment method. Add a card in Billing Portal.");
        }
        const stripe = getStripe();
        if (!stripe) {
          throw new Error("Stripe is not configured");
        }
        const customer = await stripe.customers.retrieve(sub.stripeCustomerId);
        if (!customer.deleted) {
          const hasPaymentMethod = customer.invoice_settings?.default_payment_method || customer.default_source;
          if (!hasPaymentMethod) {
            throw new Error("Auto-refill requires a saved payment method. Add a card in Billing Portal.");
          }
        }
      }

      const setting = await ctx.prisma.autoRefillSetting.upsert({
        where: { subscriptionId: sub.id },
        update: {
          enabled: input.enabled,
          thresholdPercent: input.thresholdPercent ?? 20,
          refillPackLinks: input.refillPackLinks ?? getRefillPack(sub.plan).links,
          maxMonthlySpend: input.maxMonthlySpend ?? 0,
        },
        create: {
          subscriptionId: sub.id,
          enabled: input.enabled,
          thresholdPercent: input.thresholdPercent ?? 20,
          refillPackLinks: input.refillPackLinks ?? getRefillPack(sub.plan).links,
          maxMonthlySpend: input.maxMonthlySpend ?? 0,
        },
      });

      return setting;
    },
  },
};
export default resolvers;
