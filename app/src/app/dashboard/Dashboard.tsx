import { useState, lazy, Suspense, useMemo, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../lib/auth";
import { useSubscription } from "../../lib/subscription";
import { AppShell } from "./AppShell";
import type { Screen, DashboardCtx } from "./types";
import { SCREEN_PATH, PATH_SCREEN } from "./types";

/* Screens are code-split so each is fetched on first navigation, and the heavy
   chart library (recharts, used by Links/Analytics) lands in its own chunk
   rather than the initial bundle. */
const LinksScreen = lazy(() => import("./LinksScreen").then((m) => ({ default: m.LinksScreen })));
const AnalyticsScreen = lazy(() => import("./AnalyticsScreen").then((m) => ({ default: m.AnalyticsScreen })));
const DomainsScreen = lazy(() => import("./DomainsScreen").then((m) => ({ default: m.DomainsScreen })));
const BioScreen = lazy(() => import("./BioScreen").then((m) => ({ default: m.BioScreen })));
const BulkScreen = lazy(() => import("./BulkScreen").then((m) => ({ default: m.BulkScreen })));
const WebhooksScreen = lazy(() => import("./WebhooksScreen").then((m) => ({ default: m.WebhooksScreen })));
const ApiKeysScreen = lazy(() => import("./ApiKeysScreen").then((m) => ({ default: m.ApiKeysScreen })));
const MCPScreen = lazy(() => import("./MCPScreen").then((m) => ({ default: m.MCPScreen })));
const BillingScreen = lazy(() => import("./BillingScreen").then((m) => ({ default: m.BillingScreen })));
const PlansScreen = lazy(() => import("./BillingScreen").then((m) => ({ default: m.PlansScreen })));
const SettingsScreen = lazy(() => import("./SettingsScreen").then((m) => ({ default: m.SettingsScreen })));
const QuotaExceededModal = lazy(() => import("./BillingScreen").then((m) => ({ default: m.QuotaExceededModal })));

function ScreenFallback() {
  return <div className="p-6 text-sm" style={{ color: "#7880a0" }}>Loading…</div>;
}

/* The dashboard is a single mounted container that renders one screen at a
   time. Screen selection is driven by the URL (deep-linkable, no /dash
   prefix) rather than internal state, so the back button and direct links
   work. Modal + plan state stays local to this container. */
export function Dashboard() {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const screen: Screen = PATH_SCREEN[location.pathname] ?? "links";
  const setScreen = useCallback((s: Screen) => navigate(SCREEN_PATH[s]), [navigate]);

  const { plan, used, allowance, status, cancelAtPeriodEnd, currentPeriodEnd, refetch: refetchUsage } = useSubscription();
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Destructure user into primitives so the ctx useMemo only recalculates
  // when the actual name/email change, not on every refetch object identity.
  const userName = user?.name ?? null;
  const userEmail = user?.email ?? null;

  const ctx: DashboardCtx = useMemo(() => ({
    plan,
    setPlan: () => {}, // plan is driven by the real subscription, not local state
    screen, setScreen,
    selectedLinkId, setSelectedLinkId,
    showUpgradeModal, setShowUpgradeModal,
    showCreateModal, setShowCreateModal,
    user: userName && userEmail ? { name: userName, email: userEmail } : null,
    signOut,
    used, allowance, status, cancelAtPeriodEnd, currentPeriodEnd,
    refetchUsage,
  }), [plan, screen, selectedLinkId, showUpgradeModal, showCreateModal, userName, userEmail, used, allowance, status, cancelAtPeriodEnd, currentPeriodEnd, refetchUsage, setScreen, signOut]);

  const renderScreen = () => {
    switch (screen) {
      case "links":     return <LinksScreen ctx={ctx} />;
      case "analytics": return <AnalyticsScreen />;
      case "bulk":      return <BulkScreen ctx={ctx} />;
      case "domains":   return <DomainsScreen ctx={ctx} />;
      case "bio":       return <BioScreen ctx={ctx} />;
      case "webhooks":  return <WebhooksScreen ctx={ctx} />;
      case "apikeys":   return <ApiKeysScreen ctx={ctx} />;
      case "mcp":       return <MCPScreen ctx={ctx} />;
      case "billing":   return <BillingScreen ctx={ctx} />;
      case "plans":     return <PlansScreen ctx={ctx} />;
      case "settings":  return <SettingsScreen ctx={ctx} />;
      default:          return <LinksScreen ctx={ctx} />;
    }
  };

  return (
    <>
      <AppShell ctx={ctx}>
        <Suspense fallback={<ScreenFallback />}>{renderScreen()}</Suspense>
      </AppShell>
      {showUpgradeModal && (
        <Suspense fallback={null}>
          <QuotaExceededModal ctx={ctx} />
        </Suspense>
      )}
    </>
  );
}
