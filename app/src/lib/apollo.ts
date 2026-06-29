import { ApolloClient, InMemoryCache, createHttpLink, from } from "@apollo/client";
import { onError } from "@apollo/client/link/error";
import { setContext } from "@apollo/client/link/context";
import { clearToken, getToken } from "./auth-token";

// Same-origin in prod (Caddy routes app.lnkify.io/graphql -> server); proxied to
// localhost:4000 in dev via vite.config.ts.
const httpLink = createHttpLink({ uri: "/graphql" });

function safeHeaders(raw: unknown): Record<string, string> {
  if (typeof raw !== "object" || raw === null) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

const authLink = setContext((_req, context) => {
  const token = getToken();
  return {
    headers: {
      ...safeHeaders(context.headers),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
});

function forceReauth(): void {
  clearToken();
  if (window.location.pathname !== "/auth") window.location.href = "/auth";
}

const errorLink = onError(({ graphQLErrors, networkError }) => {
  // GraphQL-level auth errors: prefer a typed extensions code, fall back to a
  // message match for resolvers that throw a plain Error.
  for (const err of graphQLErrors ?? []) {
    const code = (err.extensions as { code?: string } | undefined)?.code;
    if (code === "UNAUTHENTICATED") {
      forceReauth();
      return;
    }
  }
  // Network-level errors: a bare HTTP 401 (e.g. an expired/blocklisted token
  // rejected before reaching the GraphQL layer) must also clear the session.
  if (networkError && "statusCode" in networkError) {
    const status = (networkError as { statusCode?: number }).statusCode;
    if (status === 401) forceReauth();
  }
});

export const apolloClient = new ApolloClient({
  link: from([authLink, errorLink, httpLink]),
  cache: new InMemoryCache(),
});
