import { describe, it } from "node:test";
import assert from "node:assert";
import { randomUUID } from "node:crypto";
import type { GraphQLResolveInfo } from "graphql";
import type { PrismaClient } from "@prisma/client";

const JWT_SECRET = "test-jwt-secret-logout0000000000";
process.env.JWT_SECRET = JWT_SECRET;
process.env.APIKEY_PEPPER = "test-pepper000000000000000000000";
process.env.DATABASE_URL = "postgresql://test";

import jwt from "jsonwebtoken";
import type { Context } from "../../../context";
import logoutResolvers from "../logout/logout";
import { isTokenRevoked } from "../../../utils/tokenBlocklist";
import { resolveUserId } from "../../../utils/auth";

function buildCtx(jti: string | null): Context {
  return {
    request: {} as Context["request"],
    prisma: {} as PrismaClient,
    userId: jti ? "user-1" : null,
    apiKeyId: null,
    jti,
    getUserId: (ctx: Context, throwErrors = true): string | null => {
      if (ctx.userId) return ctx.userId;
      if (throwErrors) throw new Error("You need to be authenticated.");
      return null;
    },
    rateLimitStore: {
      hit: () =>
        Promise.resolve({ allowed: true, remaining: 100, resetAt: Date.now() + 60000 }),
    },
    redis: null,
    entitlements: null,
  };
}

const emptyInfo = {} as GraphQLResolveInfo;
const emptyParent = {} as Record<string, never>;

function runLogout(ctx: Context): Promise<boolean> {
  const fn = logoutResolvers.Mutation!.logout! as (
    p: unknown,
    a: unknown,
    c: Context,
    i: GraphQLResolveInfo,
  ) => Promise<boolean>;
  return fn(emptyParent, {}, ctx, emptyInfo);
}

function mockRequest(headers: Record<string, string>): { get: (name: string) => string | undefined } {
  return { get: (name: string): string | undefined => headers[name.toLowerCase()] };
}

// JWT auth verifies the user exists / tokenVersion matches; stub a present user.
const authPrisma = {
  user: { findUnique: (): { tokenVersion: number } => ({ tokenVersion: 0 }) },
} as unknown as PrismaClient;

void describe("logout", () => {
  void it("revokes the caller's jti and blocks the token afterwards", async () => {
    const jti = randomUUID();
    const userId = "user-1";
    const token = jwt.sign({ userId, jti }, JWT_SECRET, { algorithm: "HS256", expiresIn: "7d" });

    // Token resolves to a user before logout.
    const before = await resolveUserId(mockRequest({ authorization: `Bearer ${token}` }), authPrisma);
    assert.equal(before.userId, userId);
    assert.equal(before.jti, jti);
    assert.equal(await isTokenRevoked(jti), false);

    const result = await runLogout(buildCtx(jti));
    assert.equal(result, true);

    // The jti is now revoked, and the same token no longer authenticates.
    assert.equal(await isTokenRevoked(jti), true);
    const after = await resolveUserId(mockRequest({ authorization: `Bearer ${token}` }), authPrisma);
    assert.equal(after.userId, null);
  });

  void it("returns false without throwing when there is no jti", async () => {
    const result = await runLogout(buildCtx(null));
    assert.equal(result, false);
  });
});
