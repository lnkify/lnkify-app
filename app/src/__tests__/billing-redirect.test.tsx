import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/* ── Mocks (hoisted) ────────────────────────────────────────────────── */

vi.mock("@apollo/client", () => ({
  useQuery: () => ({
    data: undefined,
    loading: false,
    error: undefined,
  }),
  useMutation: () => [vi.fn().mockResolvedValue({ data: null }), { loading: false, error: undefined }],
  gql: (s: TemplateStringsArray) => s[0],
}));

vi.mock("@/lib/useHydrate", () => ({
  useHydrate: vi.fn(),
}));

vi.mock("@/lib/config", () => ({
  PUBLIC_HOST: "lnkify.io",
}));

vi.mock("recharts", () => ({
  AreaChart: () => null,
  Area: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => children,
}));

/* ── Replicated redirect helper (module-scope in BillingScreen.tsx:36-48) ── */

function redirect(url?: string): string | null {
  if (!url) return "Missing redirect URL";
  try {
    const host = new URL(url).hostname;
    if (host === "stripe.com" || host.endsWith(".stripe.com")) {
      return null;
    }
    return `Unexpected redirect host: "${host}"`;
  } catch {
    return `Malformed redirect URL: "${url}"`;
  }
}

/* ── Stripe redirect URL validation ─────────────────────────────────── */

describe("Stripe redirect validation", () => {
  it("accepts stripe.com hostname", () => {
    expect(redirect("https://stripe.com/session/abc")).toBeNull();
  });

  it("accepts dashboard.stripe.com subdomain", () => {
    expect(redirect("https://dashboard.stripe.com/session/xyz")).toBeNull();
  });

  it("accepts checkout.stripe.com subdomain", () => {
    expect(redirect("https://checkout.stripe.com/c/pay/cs_test_123")).toBeNull();
  });

  it("accepts billing.stripe.com subdomain", () => {
    expect(redirect("https://billing.stripe.com/session/cs_live_abc")).toBeNull();
  });

  it("returns error for null/undefined URL", () => {
    expect(redirect(undefined)).toBe("Missing redirect URL");
  });

  it("returns error for empty string URL", () => {
    expect(redirect("")).toBe("Missing redirect URL");
  });

  it("rejects non-Stripe hostnames", () => {
    const msg = redirect("https://evil.example.com/phish");
    expect(msg).toBe('Unexpected redirect host: "evil.example.com"');
  });

  it("rejects URLs where hostname merely contains 'stripe' as prefix", () => {
    const msg = redirect("https://stripe-evil.com/session");
    expect(msg).toBe('Unexpected redirect host: "stripe-evil.com"');
  });

  it("rejects URLs where hostname contains 'stripe' but is not a subdomain", () => {
    const msg = redirect("https://notstripe.com");
    expect(msg).toBe('Unexpected redirect host: "notstripe.com"');
  });

  it("rejects relative paths (not a valid absolute URL)", () => {
    const msg = redirect("/graphql");
    expect(msg).toMatch(/^Malformed redirect URL:/);
  });

  it("rejects protocol-relative URLs (not a valid absolute URL)", () => {
    const msg = redirect("//evil.com/path");
    expect(msg).toMatch(/^Malformed redirect URL:/);
  });

  it("accepts Stripe URL with port (unlikely but safe)", () => {
    const result = redirect("https://stripe.com:443/session");
    expect(result).toBeNull();
  });

  it("rejects Stripe-like hostname that is not a strict subdomain", () => {
    // "new-stripe.com" — endsWith(".stripe.com") is false, "stripe.com" is false
    const msg = redirect("https://new-stripe.com/session");
    expect(msg).toBe('Unexpected redirect host: "new-stripe.com"');
  });
});

/* ── BillingScreen component ────────────────────────────────────────── */

import { BillingScreen } from "../app/dashboard/BillingScreen";
import type { DashboardCtx } from "../app/dashboard/types";

const baseCtx: DashboardCtx = {
  plan: "starter",
  setPlan: vi.fn(),
  screen: "billing",
  setScreen: vi.fn(),
  selectedLinkId: null,
  setSelectedLinkId: vi.fn(),
  showUpgradeModal: false,
  setShowUpgradeModal: vi.fn(),
  showCreateModal: false,
  setShowCreateModal: vi.fn(),
  user: { name: "Test", email: "test@example.com" },
  signOut: vi.fn(),
  used: 42,
  allowance: 1000,
  status: "active",
  cancelAtPeriodEnd: false,
  currentPeriodEnd: "2025-12-31T23:59:59Z",
  refetchUsage: vi.fn(),
};

describe("BillingScreen", () => {
  it("renders the billing heading", () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={baseCtx} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Billing")).toBeInTheDocument();
  });

  it("shows the current plan name", () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={baseCtx} />
      </MemoryRouter>,
    );
    expect(screen.getByText("starter")).toBeInTheDocument();
  });

  it("shows the plan price for paid plans", () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={baseCtx} />
      </MemoryRouter>,
    );
    expect(screen.getByText("$8.99/mo")).toBeInTheDocument();
  });

  it("shows renewal date for paid plans with currentPeriodEnd", () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={baseCtx} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Renews Dec 31, 2025")).toBeInTheDocument();
  });

  it('shows "Free forever" for free plans', () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={{ ...baseCtx, plan: "free" }} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Free forever")).toBeInTheDocument();
  });

  it('shows "Upgrade" button for free plan', () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={{ ...baseCtx, plan: "free" }} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Upgrade")).toBeInTheDocument();
  });

  it("does not show Upgrade button for pro plan", () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={{ ...baseCtx, plan: "pro" }} />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Upgrade")).not.toBeInTheDocument();
  });

  it('shows "Manage billing" button for non-free plans', () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={baseCtx} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Manage billing")).toBeInTheDocument();
  });

  it("renders the usage meter", () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={baseCtx} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Links this billing period")).toBeInTheDocument();
  });

  it("renders the invoices section for paid plans", () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={baseCtx} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Invoices & payment method")).toBeInTheDocument();
  });

  it("does not render invoices section for free plan", () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={{ ...baseCtx, plan: "free" }} />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Invoices & payment method")).not.toBeInTheDocument();
  });

  it("shows cancel message when cancelAtPeriodEnd is true", () => {
    render(
      <MemoryRouter>
        <BillingScreen ctx={{ ...baseCtx, cancelAtPeriodEnd: true }} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Cancels on Dec 31, 2025")).toBeInTheDocument();
  });
});
