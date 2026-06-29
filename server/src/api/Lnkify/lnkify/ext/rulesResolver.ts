import type { Context } from "../../../../context";
import type { Resolvers } from "../../../../__generated__/resolvers";
import { coerceStoredRules } from "./rules";

const resolvers: Resolvers<Context> = {
  lnkify: {
    rules: (lnkify, _args, _ctx) => {
      // Prisma's Json column is surfaced as `unknown`; validate defensively.
      const stored = (lnkify as { rules?: unknown }).rules;
      const rules = coerceStoredRules(stored);
      return rules.length > 0 ? rules : null;
    },
  },
};
export default resolvers;
