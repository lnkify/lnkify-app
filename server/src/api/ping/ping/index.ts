import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  Query: {
    ping: () => "pong",
  },
};

export default resolvers;
