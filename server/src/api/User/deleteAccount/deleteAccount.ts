import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { getStripe } from "../../../billing/stripe";

const resolvers: Resolvers<Context> = {
  Mutation: {
    deleteAccount: async (_: unknown, _args: unknown, ctx: Context) => {
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Authentication required");

      const sub = await ctx.prisma.subscription.findUnique({ where: { userId } });
      if (sub?.stripeCustomerId) {
        const stripe = getStripe();
        if (stripe) {
          if (sub.stripeSubscriptionId) {
            try {
              await stripe.subscriptions.cancel(sub.stripeSubscriptionId);
            } catch {
              // Non-critical: subscription may already be canceled
            }
          }
          try {
            await stripe.customers.del(sub.stripeCustomerId);
          } catch {
            // Non-critical: customer may already be deleted
          }
        }
      }

      // Revoke API keys and bump tokenVersion before deleting, so any auth
      // attempt racing the delete (or a cached row) is rejected immediately.
      // The ApiKey FK is onDelete: Cascade, but revoking first closes the
      // window between cancel-billing and the row actually being removed.
      await ctx.prisma.apiKey.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }).catch(() => {});
      await ctx.prisma.user.update({
        where: { id: userId },
        data: { tokenVersion: { increment: 1 } },
      }).catch(() => {});

      await ctx.prisma.user.delete({ where: { id: userId } });

      return true;
    },
  },
};
export default resolvers;
