import type { Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import handleHitInsert from "../utils/hitInsert";
import { logger } from "../utils/logger";
import { slugCache } from "../utils/slugCache";
import { fireEvent } from "../utils/webhookDelivery";
import { enqueueHit } from "../utils/backpressureQueue";
import { coerceStoredRules, evaluateRules } from "../api/Lnkify/lnkify/ext/rules";
import { env } from "../utils/env";

const defaultApex = (() => {
  try {
    return new URL(env.PUBLIC_BASE_URL).hostname;
  } catch {
    return "lnkify.io";
  }
})();

const handleAll = async (req: Request, res: Response, prisma: PrismaClient): Promise<void> => {
  const testMode = process.env.NODE_ENV === "development";

  const subPath = req.path.split("/")[1];
  const hostname = (req.hostname || "").split(":")[0];
  const channel = typeof req.query.qr === "string" ? "qr" : "click";

  if (!subPath) {
    res.status(404).send("Not found");
    return;
  }

  try {
    const clientIp = testMode ? "127.0.0.1" : req.ip;
    const userAgent = req.headers["user-agent"] ?? "";

    const normalizedHost = (hostname === "localhost" || hostname === `www.${defaultApex}`) ? defaultApex : hostname;
    const cacheKey = `${normalizedHost}:${subPath}`;

    const cached = slugCache.get(cacheKey);
    if (cached) {
      // Smart routing: rules need per-request evaluation. Country is best-effort
      // and not cheaply available pre-redirect, so only device/time match here.
      const match = cached.rules.length > 0
        ? evaluateRules(cached.rules, { userAgent })
        : null;
      const redirectTarget = match ? match.target : cached.target;
      const matchedRuleId = match ? String(match.index) : undefined;

      if (!/^https?:\/\//i.test(redirectTarget)) {
        res.status(400).send("Invalid redirect target");
        return;
      }
      if (cached.enableTracking) {
        enqueueHit(() => handleHitInsert({ prisma, lnkifyId: cached.id, userAgent, ip: clientIp ?? "", channel, ...(matchedRuleId ? { matchedRuleId } : {}) }));
      }
      // Hot-path: skip the webhook query entirely when the owner is anonymous or
      // has no enabled webhooks (cached hint). Eventually-consistent within TTL.
      if (cached.ownerUserId && cached.hasWebhooks) {
        enqueueHit(() => fireEvent(prisma, cached.ownerUserId!, "link.clicked", { id: cached.id, slug: subPath, target: redirectTarget }));
      }
      res.redirect(redirectTarget);
      return;
    }

    let data = null;

    const apexHostnames = new Set([defaultApex, `www.${defaultApex}`, "localhost"]);
    const isApexOrAlias = hostname ? apexHostnames.has(hostname) : false;

    if (hostname && !isApexOrAlias) {
      const domain = await prisma.domain.findUnique({
        where: { hostname, verified: true },
        select: { id: true },
      });
      if (domain) {
        data = await prisma.lnkify.findFirst({
          where: { lnkify: subPath, domainId: domain.id },
          select: { target: true, id: true, hitCount: true, enableTracking: true, userId: true, rules: true },
        });
      }
    }

    if (!data) {
      data = await prisma.lnkify.findFirst({
        where: { lnkify: subPath, domainId: null },
        select: {
          target: true,
          id: true,
          hitCount: true,
          enableTracking: true,
          userId: true,
          rules: true,
        },
      });
    }

    if (!data || !data.target) {
      res.status(404).send("Target not found");
      return;
    }

    const rules = coerceStoredRules(data.rules);

    // Compute the cheap hasWebhooks hint once, when the entry is first built.
    let hasWebhooks = false;
    if (data.userId) {
      const webhookCount = await prisma.webhook.count({
        where: { userId: data.userId, enabled: true },
      });
      hasWebhooks = webhookCount > 0;
    }

    slugCache.set(cacheKey, {
      target: data.target,
      id: data.id,
      enableTracking: data.enableTracking,
      ownerUserId: data.userId ?? null,
      hasWebhooks,
      rules,
    });

    const match = rules.length > 0 ? evaluateRules(rules, { userAgent }) : null;
    const redirectTarget = match ? match.target : data.target;
    const matchedRuleId = match ? String(match.index) : undefined;

    if (!/^https?:\/\//i.test(redirectTarget)) {
      res.status(400).send("Invalid redirect target");
      return;
    }

    if (data.enableTracking) {
      enqueueHit(() => handleHitInsert({ prisma, lnkifyId: data.id, userAgent, ip: clientIp ?? "", channel, ...(matchedRuleId ? { matchedRuleId } : {}) }));
    }

    if (data.userId && hasWebhooks) {
      enqueueHit(() => fireEvent(prisma, data.userId!, "link.clicked", { id: data.id, slug: subPath, target: redirectTarget }));
    }

    res.redirect(redirectTarget);
  } catch (e) {
    logger.error({ err: e }, "unhandled error");
    if (!res.headersSent) {
      res.status(500).send("Internal Server Error");
    }
  }
};

export { handleAll };
