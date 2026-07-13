import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import { Plan } from "../../../__generated__/resolvers";
import { getBillingPlans } from "../../../billing/pricingCache";

function mapPlan(raw: string): Plan {
  if (raw === "FREE") return Plan.FREE;
  if (raw === "STARTER") return Plan.STARTER;
  if (raw === "PRO") return Plan.PRO;
  throw new Error(`Unknown plan: ${raw}`);
}

const resolvers: Resolvers<Context> = {
  Query: {
    plans: () => {
      return getBillingPlans().map(p => ({
        plan: mapPlan(p.plan),
        interval: p.interval,
        priceId: p.priceId || null,
        displayPrice: p.displayPrice,
        displayPerMonth: p.displayPerMonth,
        yearlyTotal: p.yearlyTotal || null,
        links: p.links,
        description: p.description,
        features: p.features,
      }));
    },
  },
};
export default resolvers;
