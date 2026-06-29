import jwt, { type JwtPayload } from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { env } from "./env";
import { hashApiKey } from "./apiKey";
import { shouldUpdateLastUsed } from "./lastUsedThrottle";
import { isTokenRevoked } from "./tokenBlocklist";
import { logger } from "./logger";
import { entitlementsOf } from "../billing/quota";

export interface AuthResult {
  userId: string | null;
  apiKeyId: string | null;
  jti: string | null;
}

// Single place that mints user JWTs so every issue site embeds the current
// tokenVersion. resolveUserId rejects tokens whose tv no longer matches the
// user's (password reset, forced logout) or whose user no longer exists.
export function signAuthToken(userId: string, tokenVersion: number): string {
  return jwt.sign(
    { userId, tv: tokenVersion, jti: randomUUID() },
    env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "7d" },
  );
}

export async function resolveUserId(request: { get: (name: string) => string | undefined }, prisma: PrismaClient): Promise<AuthResult> {
  const authHeader = request.get("Authorization");
  const apiKeyHeader = request.get("x-api-key");

  const secret = apiKeyHeader ?? (authHeader?.startsWith("Bearer lf_live_") ? authHeader.slice(7) : null);

  if (secret) {
    const hashedKey = hashApiKey(secret);
    const key = await prisma.apiKey.findUnique({ where: { hashedKey } });
    if (!key) return { userId: null, apiKeyId: null, jti: null };
    if (key.revokedAt) return { userId: null, apiKeyId: null, jti: null };
    if (key.expiresAt && key.expiresAt < new Date()) return { userId: null, apiKeyId: null, jti: null };

    if (shouldUpdateLastUsed(key.id)) {
      prisma.apiKey.update({
        where: { id: key.id },
        data: { lastUsedAt: new Date() },
      }).catch((err: unknown) => {
        // Best-effort, throttled write — but surface failures so a persistently
        // failing update (e.g. DB pressure) is visible rather than silent.
        logger.warn({ err: err instanceof Error ? err.message : String(err), apiKeyId: key.id }, "apiKey lastUsedAt update failed");
      });
    }

    if (env.BILLING_ENFORCE) {
      // A missing subscription row means Free entitlements — NOT an implicit
      // bypass. Free has no apiAccess, so the key is rejected under enforcement.
      const sub = await prisma.subscription.findUnique({ where: { userId: key.userId } });
      if (!entitlementsOf(sub).apiAccess) return { userId: null, apiKeyId: null, jti: null };
    }

    return { userId: key.userId, apiKeyId: key.id, jti: null };
  }

  if (authHeader) {
    try {
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : authHeader;
      const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }) as JwtPayload & { userId: string; jti?: string; tv?: number };
      if (decoded.jti && await isTokenRevoked(decoded.jti)) return { userId: null, apiKeyId: null, jti: null };
      // Reject tokens for deleted users and tokens issued before the user's
      // tokenVersion was bumped (password reset / forced logout). Tokens minted
      // before token-versioning existed carry no tv and match the default 0.
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { tokenVersion: true },
      });
      if (!user) return { userId: null, apiKeyId: null, jti: null };
      if ((decoded.tv ?? 0) !== user.tokenVersion) return { userId: null, apiKeyId: null, jti: null };
      return { userId: decoded.userId, apiKeyId: null, jti: decoded.jti ?? null };
    } catch {
      return { userId: null, apiKeyId: null, jti: null };
    }
  }

  return { userId: null, apiKeyId: null, jti: null };
}

export const getUserId = (ctx: { userId: string | null }, throwErrors = true): string | null => {
  if (ctx.userId) return ctx.userId;
  if (throwErrors) throw new Error("You need to be authenticated.");
  return null;
};
