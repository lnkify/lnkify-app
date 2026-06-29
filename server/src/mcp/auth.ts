import type { Request, Response, NextFunction } from "express";
import type { PrismaClient } from "@prisma/client";
import { resolveUserId } from "../utils/auth";
import { entitlementsOf } from "../billing/quota";
import { env } from "../utils/env";

export interface McpAuthInfo {
  userId: string;
  apiKeyId: string | null;
}

export function mcpAuth(prisma: PrismaClient) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.auth?.extra?.userId;
    if (typeof userId !== "string") {
      res.status(401).json({
        jsonrpc: "2.0",
        error: { code: -32001, message: "Unauthorized. Provide x-api-key or Authorization: Bearer header." },
      });
      return;
    }

    // Resolve entitlements once here and stash them on req.auth.extra so the MCP
    // rate-limit bucket reuses them instead of re-querying the subscription.
    // No subscription row ⇒ Free entitlements (mcpAccess: false), not a bypass.
    const sub = await prisma.subscription.findUnique({ where: { userId } });
    const ent = entitlementsOf(sub);
    if (env.BILLING_ENFORCE && !ent.mcpAccess) {
      res.status(403).json({
        jsonrpc: "2.0",
        error: { code: -32003, message: `MCP access requires a paid plan (Starter or Pro). Upgrade at ${env.APP_URL}/dash/billing` },
      });
      return;
    }
    if (req.auth?.extra) {
      (req.auth.extra).entitlements = ent;
    }

    next();
  };
}

export async function getMcpAuthInfo(
  req: { get: (name: string) => string | undefined },
  prisma: PrismaClient,
): Promise<McpAuthInfo | null> {
  const auth = await resolveUserId(req, prisma);
  if (!auth.userId) return null;
  return { userId: auth.userId, apiKeyId: auth.apiKeyId };
}
