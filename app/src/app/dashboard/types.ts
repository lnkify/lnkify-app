export type Plan = "free" | "starter" | "pro";

export type Screen =
  | "links"
  | "analytics"
  | "bulk"
  | "domains"
  | "bio"
  | "webhooks"
  | "apikeys"
  | "mcp"
  | "billing"
  | "plans"
  | "settings";

export interface DashboardCtx {
  plan: Plan;
  setPlan: (p: Plan) => void;
  screen: Screen;
  setScreen: (s: Screen) => void;
  selectedLinkId: string | null;
  setSelectedLinkId: (id: string | null) => void;
  showUpgradeModal: boolean;
  setShowUpgradeModal: (v: boolean) => void;
  showCreateModal: boolean;
  setShowCreateModal: (v: boolean) => void;
  /* Real session identity + live usage, injected by the routing container. */
  user: { name: string; email: string } | null;
  signOut: () => void;
  used: number;
  allowance: number;
  status: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  refetchUsage: () => void;
}

/* Screen <-> URL path mapping (the dashboard is served at the root of
   app.lnkify.io, so paths have no /dash prefix). */
export const SCREEN_PATH: Record<Screen, string> = {
  links: "/",
  analytics: "/analytics",
  bulk: "/bulk",
  domains: "/domains",
  bio: "/bio",
  webhooks: "/webhooks",
  apikeys: "/api-keys",
  mcp: "/mcp",
  billing: "/billing",
  plans: "/plans",
  settings: "/settings",
};

function isScreen(key: string): key is Screen {
  return Object.prototype.hasOwnProperty.call(SCREEN_PATH, key);
}

export const PATH_SCREEN: Record<string, Screen> = (() => {
  const m: Record<string, Screen> = {};
  for (const key of Object.keys(SCREEN_PATH)) {
    if (isScreen(key)) {
      m[SCREEN_PATH[key]] = key;
    }
  }
  return m;
})();

// WARNING: Plan limits and prices below are hardcoded on the frontend.
// The server `plans` GraphQL query is the live source of truth for plan
// metadata (pricing, features, limits). Changes to Stripe product
// configuration must be mirrored here to keep the dashboard in sync.
// The dashboard PlansScreen already uses the `plans` query for rendering;
// these constants provide offline defaults and type guards. Keep them in
// sync with server Stripe configuration and web/src/lib/pricing.ts.
export const PLAN_LIMITS: Record<Plan, { links: number; domains: number; analytics: string; bulk: number | null; bioPages: number; webhooks: number | null; hasApi: boolean; hasMcp: boolean }> = {
  free:    { links: 25,   domains: 0, analytics: "90 days",   bulk: null, bioPages: 1,  webhooks: null, hasApi: false, hasMcp: false },
  starter: { links: 1000, domains: 1, analytics: "12 months", bulk: 100,  bioPages: 3,  webhooks: null, hasApi: true,  hasMcp: true  },
  pro:     { links: 7500, domains: 5, analytics: "24 months", bulk: 500,  bioPages: 10, webhooks: 5,    hasApi: true,  hasMcp: true  },
};

export const PLAN_PRICE: Record<Plan, { monthly: number; annual: number }> = {
  free:    { monthly: 0,     annual: 0 },
  starter: { monthly: 8.99,  annual: 7.5 },
  pro:     { monthly: 38.99, annual: 32.5 },
};
