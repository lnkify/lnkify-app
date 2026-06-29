import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";

const resolvers: Resolvers<Context> = {
  hit: {
    lnkify: (parent, _args, ctx) => {
      const { prisma } = ctx;
      return prisma.lnkify.findUnique({
        where: { id: parent.lnkifyId },
      });
    },
    timezone: (parent, _args, _ctx) => ({
      name: parent.timezoneName,
      offset: parent.timezoneOffset,
      id: parent.timezoneId,
      abbreviation: parent.timezoneAbbreviation,
    }),
    location: (parent, _args, _ctx) => ({
      name: parent.locationName,
      city: parent.locationCity,
      postal: parent.locationPostal,
      country: { name: parent.locationCountryName, code: parent.locationCountryCode },
      continent: { name: parent.locationContinentName, code: parent.locationContinentCode },
    }),
    browser: (parent, _args, _ctx) => ({
      name: parent.browserName,
      version: parent.browserVersion,
    }),
    os: (parent, _args, _ctx) => ({
      name: parent.OSName,
      version: parent.OSVersion,
    }),
    ip: (_parent, _args, _ctx) => null,
  },
  Query: {
    hit: async (_parent, { id: hitId }, ctx) => {
      const { prisma } = ctx;
      const userId = ctx.getUserId(ctx);
      if (!userId) throw new Error("Not authenticated");

      // Project only the columns the GraphQL `hit` type (and its field
      // resolvers below) actually expose, rather than spreading the whole row.
      const hit = await prisma.hits.findUnique({
        where: { id: hitId },
        select: {
          id: true,
          lnkifyId: true,
          ip: true,
          type: true,
          isp: true,
          channel: true,
          matchedRuleId: true,
          bioLinkId: true,
          createdAt: true,
          timezoneName: true,
          timezoneOffset: true,
          timezoneId: true,
          timezoneAbbreviation: true,
          locationName: true,
          locationCity: true,
          locationPostal: true,
          locationCountryName: true,
          locationCountryCode: true,
          locationContinentName: true,
          locationContinentCode: true,
          browserName: true,
          browserVersion: true,
          OSName: true,
          OSVersion: true,
        },
      });
      if (!hit) throw new Error("Hit not found");

      const lnkify = await prisma.lnkify.findUnique({
        where: { id: hit.lnkifyId },
        select: { userId: true },
      });

      if (!lnkify || lnkify.userId !== userId) {
        throw new Error("Not authorized");
      }

      return hit;
    },
  },
};

export default resolvers;
