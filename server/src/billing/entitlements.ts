import { Plan } from "@prisma/client";

export interface Entitlements {
  monthlyLinkQuota: number;
  apiAccess: boolean;
  mcpAccess: boolean;
  customDomains: number;
  analyticsRetentionDays: number;
  rateLimit: { graphqlPerMin: number; mcpPerMin: number; bulkMaxItems: number };
  canBulk: boolean;
  maxWebhooks: number;
  maxBioPages: number;
}

export const PLANS: Record<Plan, Entitlements> = {
  FREE: {
    monthlyLinkQuota: 25,
    apiAccess: false,
    mcpAccess: false,
    customDomains: 0,
    analyticsRetentionDays: 90,
    rateLimit: { graphqlPerMin: 60, mcpPerMin: 0, bulkMaxItems: 0 },
    canBulk: false,
    maxWebhooks: 0,
    maxBioPages: 1,
  },
  STARTER: {
    monthlyLinkQuota: 1000,
    apiAccess: true,
    mcpAccess: true,
    customDomains: 1,
    analyticsRetentionDays: 365,
    rateLimit: { graphqlPerMin: 120, mcpPerMin: 120, bulkMaxItems: 100 },
    canBulk: true,
    maxWebhooks: 0,
    maxBioPages: 3,
  },
  PRO: {
    monthlyLinkQuota: 7500,
    apiAccess: true,
    mcpAccess: true,
    customDomains: 5,
    analyticsRetentionDays: 730,
    rateLimit: { graphqlPerMin: 240, mcpPerMin: 240, bulkMaxItems: 500 },
    canBulk: true,
    maxWebhooks: 5,
    maxBioPages: 10,
  },
};

export class FeatureNotInPlanError extends Error {
  code = "FEATURE_NOT_IN_PLAN";
  constructor(message: string) {
    super(message);
    this.name = "FeatureNotInPlanError";
  }
}
