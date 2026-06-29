import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/* ── Mocks hoisted before any imports ───────────────────────────────── */

const refetchSpy = vi.fn();

vi.mock("@apollo/client", () => ({
  useMutation: () => [
    vi.fn().mockResolvedValue({ data: { login: { token: "x" } } }),
    { loading: false, error: undefined },
  ],
  useQuery: () => ({
    data: undefined,
    loading: true,
    error: undefined,
    refetch: refetchSpy,
  }),
  gql: (s: TemplateStringsArray) => s[0],
}));

const signOutSpy = vi.fn();

vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    isAuthenticated: false,
    signIn: vi.fn(),
    signOut: signOutSpy,
  }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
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

/* ── Real imports ──────────────────────────────────────────────────── */

import { LoginPage } from "@/app/pages/LoginPage";
import { LinksScreen } from "@/app/dashboard/LinksScreen";
import type { DashboardCtx } from "@/app/dashboard/types";

/* ── Helpers ───────────────────────────────────────────────────────── */

function ctx(overrides: Partial<DashboardCtx> = {}): DashboardCtx {
  return {
    plan: "free",
    setPlan: vi.fn(),
    screen: "links",
    setScreen: vi.fn(),
    selectedLinkId: null,
    setSelectedLinkId: vi.fn(),
    showUpgradeModal: false,
    setShowUpgradeModal: vi.fn(),
    showCreateModal: false,
    setShowCreateModal: vi.fn(),
    user: null,
    signOut: signOutSpy,
    used: 0,
    allowance: 25,
    status: null,
    cancelAtPeriodEnd: false,
    currentPeriodEnd: null,
    refetchUsage: vi.fn(),
    ...overrides,
  };
}

/* ── LoginPage ─────────────────────────────────────────────────────── */

describe("LoginPage", () => {
  it("renders the sign-in heading and subtext", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByText("Welcome back to lnkify.")).toBeInTheDocument();
  });

  it("renders email and password input fields", () => {
    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(container.querySelector('input[type="email"]')).not.toBeNull();
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
  });

  it("renders the submit button", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("renders a link to the sign-up page", () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("New to lnkify?")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Create an account" });
    expect(link).toHaveAttribute("href", "/auth/signup");
  });
});

/* ── LinksScreen ───────────────────────────────────────────────────── */

describe("LinksScreen", () => {
  it("renders the page title and description", () => {
    render(
      <MemoryRouter>
        <LinksScreen ctx={ctx()} />
      </MemoryRouter>,
    );

    expect(screen.getByText("Links")).toBeInTheDocument();
    expect(screen.getByText("0 links")).toBeInTheDocument();
  });

  it("renders the Create link button", () => {
    render(
      <MemoryRouter>
        <LinksScreen ctx={ctx()} />
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: /create link/i })).toBeInTheDocument();
  });

  it("renders the search input", () => {
    render(
      <MemoryRouter>
        <LinksScreen ctx={ctx()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByPlaceholderText("Search links or destinations…"),
    ).toBeInTheDocument();
  });

  it("displays the loading indicator while data loads", () => {
    render(
      <MemoryRouter>
        <LinksScreen ctx={ctx()} />
      </MemoryRouter>,
    );

    expect(screen.getByText("Loading links…")).toBeInTheDocument();
  });
});
