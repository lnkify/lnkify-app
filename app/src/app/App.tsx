import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Dashboard } from "./dashboard/Dashboard";
import { LoginPage } from "./pages/LoginPage";
import { SignupPage } from "./pages/SignupPage";

function FullScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: "var(--bg)", color: "var(--text-dim)" }}>
      {children}
    </div>
  );
}

function Protected({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <FullScreen>Loading…</FullScreen>;
  if (!isAuthenticated) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function GuestOnly({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return <Navigate to="/" replace />;
  return <>{children}</>;
}

// Auth lives at /auth*; everything else is the dashboard, served at the root
// of app.lnkify.io. The Dashboard container resolves the active screen from
// the URL, so a single splat route covers all dashboard paths.
export default function App() {
  return (
    <Routes>
      <Route path="/auth" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/auth/signup" element={<GuestOnly><SignupPage /></GuestOnly>} />
      <Route path="/*" element={<Protected><Dashboard /></Protected>} />
    </Routes>
  );
}
