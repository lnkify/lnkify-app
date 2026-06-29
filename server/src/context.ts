import type { PrismaClient } from "@prisma/client";
import type { Request } from "express";
import type { Redis } from "ioredis";
import type { Entitlements } from "./billing/entitlements";
import type { RateLimitStore } from "./utils/rateLimit/store";

export interface Context {
  request: Request;
  prisma: PrismaClient;
  userId: string | null;
  apiKeyId: string | null;
  jti: string | null;
  getUserId: (ctx: Context, throwErrors?: boolean) => string | null;
  rateLimitStore: RateLimitStore;
  redis: Redis | null;
  entitlements: Entitlements | null;
}
