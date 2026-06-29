import type { Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import { env } from "../utils/env";

export async function handleTlsCheck(req: Request, res: Response, prisma: PrismaClient): Promise<void> {
  const expectedSecret = env.CADDY_TLS_CHECK_SECRET;
  if (expectedSecret && req.headers["x-tls-check-secret"] !== expectedSecret) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const domain = req.query.domain as string;
  if (!domain) {
    res.status(400).json({ error: "Missing domain parameter" });
    return;
  }

  const hostname = domain.toLowerCase().trim();

  if (hostname.length > 253 ||
      !/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(hostname)) {
    res.status(400).json({ error: "Invalid domain" });
    return;
  }

  try {
    const verified = await prisma.domain.findUnique({ where: { hostname, verified: true } });
    if (verified) {
      res.status(200).json({ allowed: true });
    } else {
      res.status(403).json({ allowed: false, reason: "Domain not verified" });
    }
  } catch {
    res.status(500).json({ error: "Internal error" });
  }
}
