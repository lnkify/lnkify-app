import handleHitInsert from "../../../utils/hitInsert";
import type { Context } from "../../../context";
import type { Resolvers } from "../../../__generated__/resolvers";
import type { PrismaClient } from "@prisma/client";
import { logger } from "../../../utils/logger";

// Intentionally public: this is the link-resolution API (slug -> destination),
// the core function of a shortener. It is not ownership-gated by design, and is
// protected by the GraphQL per-IP rate limiter. A hit is recorded when the
// link has tracking enabled, mirroring the redirect path.
const resolveTarget = async (_: unknown, { lnkify, hostname }: { lnkify: string; hostname?: string | null }, ctx: Context) => {
  const { prisma } = ctx;

  // When a custom-domain hostname is supplied, resolve the link scoped to that
  // verified domain (matching @@unique([lnkify, domainId])); otherwise resolve
  // on the default apex (domainId null).
  let domainId: string | null = null;
  if (hostname) {
    const domain = await prisma.domain.findFirst({
      where: { hostname, verified: true },
      select: { id: true },
    });
    if (!domain) throw new Error("Target not found");
    domainId = domain.id;
  }

  const data = await prisma.lnkify.findFirst({
    where: { lnkify, domainId },
    select: { target: true, id: true, enableTracking: true },
  });

  if (!data || !data.target) {
    throw new Error("Target not found");
  }

  if (data.enableTracking) {
    initiateHitInsert({ prisma, id: data.id, ctx });
  }

  return data.target;
};

const resolvers: Resolvers<Context> = {
  Query: {
    targetUrl: resolveTarget,
    getTargetByLnkify: resolveTarget,
  },
};

const initiateHitInsert = ({ prisma, id: lnkifyId, ctx }: { prisma: PrismaClient; id: string; ctx: Context }): void => {
  try {
    const testMode = process.env.NODE_ENV === "development";
    const ip = testMode ? "127.0.0.1" : ctx.request.ip ?? "";
    const userAgent = (ctx.request.headers["user-agent"] as string) ?? "";

    handleHitInsert({ ip, userAgent, prisma, lnkifyId }).catch((error: unknown) => {
      logger.error({ err: error }, "ip address resolving error occured");
    });
  } catch (error) {
    logger.error({ err: error }, "ip address resolving error occured");
  }
};

export default resolvers;
