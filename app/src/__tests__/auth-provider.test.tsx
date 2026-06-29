import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

/* ── Mocks (hoisted) ────────────────────────────────────────────────── */

vi.mock("@/lib/auth-token", () => ({
  getToken: () => null,
  setToken: vi.fn(),
  clearToken: vi.fn(),
}));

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

/* ── Real imports ───────────────────────────────────────────────────── */

import { AuthProvider, useAuth } from "../lib/auth";

/* ── Helper ──────────────────────────────────────────────────────────── */

function AuthConsumer() {
  const auth = useAuth();
  return (
    <div>
      <span data-testid="is-authenticated">{String(auth.isAuthenticated)}</span>
      <span data-testid="loading">{String(auth.loading)}</span>
      <span data-testid="has-user">{String(!!auth.user)}</span>
      <span data-testid="has-signin">{String(typeof auth.signIn === "function")}</span>
      <span data-testid="has-signout">{String(typeof auth.signOut === "function")}</span>
    </div>
  );
}

function UnwrappedConsumer() {
  useAuth();
  return null;
}

/* ── Tests ──────────────────────────────────────────────────────────── */

describe("AuthProvider", () => {
  it("renders children", () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <p>Hello world</p>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText("Hello world")).toBeInTheDocument();
  });

  it("provides a context with expected shape (logged out)", () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("is-authenticated").textContent).toBe("false");
    expect(screen.getByTestId("loading").textContent).toBe("false");
    expect(screen.getByTestId("has-user").textContent).toBe("false");
    expect(screen.getByTestId("has-signin").textContent).toBe("true");
    expect(screen.getByTestId("has-signout").textContent).toBe("true");
  });

  it("AuthProvider does not crash when rendered without a router", () => {
    render(
      <AuthProvider>
        <p>No router</p>
      </AuthProvider>,
    );

    expect(screen.getByText("No router")).toBeInTheDocument();
  });

  it("throws when useAuth is called outside AuthProvider", () => {
    expect(() => {
      render(<UnwrappedConsumer />);
    }).toThrow("useAuth must be used within AuthProvider");
  });
});
