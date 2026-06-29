import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const MAX_TAKE = 1000;

const resolvers: Resolvers<Context> = {
  lnkify: {
    hits: (parent, args, ctx) => {
      const { prisma } = ctx;
      return prisma.hits.findMany({
        where: { lnkifyId: parent.id },
        orderBy: { createdAt: "desc" },
        take: Math.min(Math.max(args.take ?? 100, 1), MAX_TAKE),
        skip: Math.max(args.skip ?? 0, 0),
      });
    },
    user: (parent, _args, ctx) => {
      const { prisma } = ctx;
      if (!parent.userId) return null;
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return
      return prisma.user.findUnique({
        where: { id: parent.userId },
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
          updatedAt: true,
        },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      }) as any;
    },
    byCountryGraph: async (parent, _args, { prisma }) => {
      const res = await prisma.hits.groupBy({
        by: ["locationCountryCode", "locationCountryName"],
        _count: { id: true },
        where: { lnkifyId: parent.id },
      });

      return res.map((i) => ({
        country: { code: i.locationCountryCode, name: i.locationCountryName },
        count: i._count.id,
      }));
    },
    byChannel: async (parent, _args, { prisma }) => {
      const res = await prisma.hits.groupBy({
        by: ["channel"],
        _count: { id: true },
        where: { lnkifyId: parent.id },
      });

      return res.map((i) => ({
        channel: i.channel,
        count: i._count.id,
      }));
    },
  },
};

export default resolvers;
