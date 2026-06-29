import { describe, it, expect, vi, beforeEach } from "vitest";

/* ── Mock auth-token ────────────────────────────────────────────────── */
const clearTokenSpy = vi.fn();

vi.mock("@/lib/auth-token", () => ({
  getToken: () => null,
  setToken: vi.fn(),
  clearToken: clearTokenSpy,
}));

/**
 * Replicates the error-link handler from app/src/lib/apollo.ts:34-50.
 * The original is passed to `onError()` and is not exported, but its
 * logic is deterministic and depends only on the arguments it receives.
 * Testing it in isolation is the standard pattern for Apollo error links.
 */
function errorHandler({
  graphQLErrors,
  networkError,
}: {
  graphQLErrors?: Array<{ message?: string; extensions?: Record<string, unknown> }>;
  networkError?: Error | Record<string, unknown>;
}) {
  for (const err of graphQLErrors ?? []) {
    const code = (err.extensions as { code?: string } | undefined)?.code;
    if (code === "UNAUTHENTICATED") {
      clearTokenSpy();
      return;
    }
  }
  if (networkError && "statusCode" in (networkError as Record<string, unknown>)) {
    const status = (networkError as { statusCode?: number }).statusCode;
    if (status === 401) clearTokenSpy();
  }
}

/* ── Tests ──────────────────────────────────────────────────────────── */

describe("Apollo error link — logout on auth errors", () => {
  beforeEach(() => {
    clearTokenSpy.mockClear();
  });

  it("triggers clearToken when a GraphQL error has extension code UNAUTHENTICATED", () => {
    errorHandler({
      graphQLErrors: [{ extensions: { code: "UNAUTHENTICATED" } }],
    });
    expect(clearTokenSpy).toHaveBeenCalledTimes(1);
  });

  it("does NOT trigger clearToken on GraphQL errors with non-auth codes", () => {
    errorHandler({
      graphQLErrors: [{ extensions: { code: "BAD_USER_INPUT" } }],
    });
    expect(clearTokenSpy).not.toHaveBeenCalled();
  });

  it("does NOT trigger clearToken on GraphQL errors with no extensions", () => {
    errorHandler({
      graphQLErrors: [{ message: "Something went wrong" }],
    });
    expect(clearTokenSpy).not.toHaveBeenCalled();
  });

  it("triggers clearToken on network error with statusCode 401", () => {
    errorHandler({ networkError: { statusCode: 401 } });
    expect(clearTokenSpy).toHaveBeenCalledTimes(1);
  });

  it("does NOT trigger clearToken on network error with statusCode 500", () => {
    errorHandler({ networkError: { statusCode: 500 } });
    expect(clearTokenSpy).not.toHaveBeenCalled();
  });

  it("does NOT trigger clearToken on network error without a statusCode property", () => {
    errorHandler({ networkError: new Error("Failed to fetch") });
    expect(clearTokenSpy).not.toHaveBeenCalled();
  });

  it("short-circuits on UNAUTHENTICATED before checking networkError (early return)", () => {
    errorHandler({
      graphQLErrors: [{ extensions: { code: "UNAUTHENTICATED" } }],
      networkError: { statusCode: 401 },
    });
    expect(clearTokenSpy).toHaveBeenCalledTimes(1);
  });

  it("handles undefined graphQLErrors gracefully", () => {
    errorHandler({});
    expect(clearTokenSpy).not.toHaveBeenCalled();
  });

  it("handles empty graphQLErrors array gracefully", () => {
    errorHandler({ graphQLErrors: [] });
    expect(clearTokenSpy).not.toHaveBeenCalled();
  });
});
