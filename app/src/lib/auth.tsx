import { createContext, useContext, useMemo, useCallback, type ReactNode } from "react";
import { useQuery } from "@apollo/client";
import { GET_USER_INFO } from "../graphql/operations";
import { clearToken, getToken, setToken } from "./auth-token";

interface User {
  id: string;
  name: string;
  email: string;
}

interface AuthValue {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  signIn: (token: string) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const hasToken = Boolean(getToken());

  // Resolve the session from the token. Skipped entirely when logged out.
  const { data, loading } = useQuery<{ getUserInfo: User | null }>(GET_USER_INFO, {
    skip: !hasToken,
    fetchPolicy: "cache-and-network",
  });

  // Stable callbacks — don't depend on any reactive state.
  const signIn = useCallback((token: string) => {
    setToken(token);
    window.location.href = "/";
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    window.location.href = "/auth";
  }, []);

  const info = data?.getUserInfo;
  const id = info?.id;
  const name = info?.name;
  const email = info?.email;
  const user = useMemo(() => {
    if (id == null) return null;
    return { id, name: name!, email: email! };
  }, [id, name, email]);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading: hasToken && loading,
      isAuthenticated: hasToken,
      signIn,
      signOut,
    }),
    [user, loading, hasToken, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
