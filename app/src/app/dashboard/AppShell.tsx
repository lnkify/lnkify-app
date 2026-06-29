import { useState } from "react";
import {
  Link2, BarChart3, Globe, Users, Webhook, Key, Cpu,
  CreditCard, Settings, Search, Bell, ChevronDown,
  LogOut, HelpCircle, Layers, Zap, Menu,
} from "lucide-react";
import type { Plan, Screen, DashboardCtx } from "./types";
import { PLAN_LIMITS } from "./types";
import { PlanBadge, UsageMeter } from "./shared";

// requiredPlan drives BOTH the lock state and the badge label, so the badge can
// never disagree with what plan actually unlocks the feature (e.g. Webhooks
// requires Pro, not Starter).
const PLAN_RANK: Record<Plan, number> = { free: 0, starter: 1, pro: 2 };

const NAV_ITEMS: { icon: React.ReactNode; label: string; id: Screen; requiredPlan?: Plan }[] = [
  { icon: <Link2 size={15} />,   label: "Links",        id: "links" },
  { icon: <BarChart3 size={15}/>, label: "Analytics",   id: "analytics" },
  { icon: <Layers size={15} />,  label: "Bulk ops",     id: "bulk" },
  { icon: <Globe size={15} />,   label: "Domains",      id: "domains" },
  { icon: <Users size={15} />,   label: "Link-in-bio",  id: "bio" },
  { icon: <Webhook size={15} />, label: "Webhooks",     id: "webhooks",  requiredPlan: "pro" },
  { icon: <Key size={15} />,     label: "API Keys",     id: "apikeys",   requiredPlan: "starter" },
  { icon: <Cpu size={15} />,     label: "MCP",          id: "mcp",       requiredPlan: "starter" },
  { icon: <CreditCard size={15}/>,label: "Billing",     id: "billing" },
  { icon: <Settings size={15} />,label: "Settings",     id: "settings" },
];

function isLockedFor(plan: Plan, requiredPlan?: Plan): boolean {
  return requiredPlan ? PLAN_RANK[plan] < PLAN_RANK[requiredPlan] : false;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function AppShell({ ctx, children }: { ctx: DashboardCtx; children: React.ReactNode }) {
  const { plan, screen, setScreen, setShowUpgradeModal, user, signOut, used, allowance } = ctx;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  // Live quota: allowance comes from the subscription meter (monthly quota +
  // any refill packs); fall back to the static plan table only if unset.
  const linkLimit = allowance || PLAN_LIMITS[plan].links;
  const remaining = Math.max(0, linkLimit - used);

  const displayName = user?.name || "Account";
  const displayEmail = user?.email || "";
  const avatar = initials(displayName);

  const navContent = (
    <>
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-5 py-5 shrink-0">
        <svg width="36" height="24" viewBox="0 0 48 32" fill="none" aria-hidden="true">
          <g fill="#5B5BF6">
            <circle cx="13" cy="16" r="12" />
            <rect x="13" y="9" width="22" height="14" />
            <circle cx="35" cy="16" r="8" />
          </g>
        </svg>
        <span style={{ fontFamily: "'Inter', system-ui, sans-serif", fontSize: "1.05rem", fontWeight: 600, letterSpacing: "-0.028em", lineHeight: 1 }}>
          <span style={{ color: "#9292A0" }}>lnk</span><span style={{ color: "#5B5BF6" }}>ify</span>
        </span>
      </div>

      {/* Workspace */}
      <div className="px-3 mb-3 shrink-0">
        <button
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-left"
          style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
        >
          <div className="w-6 h-6 rounded-md flex items-center justify-center text-xs text-white shrink-0" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}>{avatar}</div>
          <span className="flex-1 text-xs truncate" style={{ color: "#c4c9e2", fontWeight: 600 }}>{displayName}</span>
          <ChevronDown size={12} style={{ color: "#4a5270" }} />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 overflow-y-auto">
        <div className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const isLocked = isLockedFor(plan, item.requiredPlan);
            const isActive = screen === item.id;
            return (
              <button
                key={item.id}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all"
                style={{
                  background: isActive ? "rgba(99,102,241,0.12)" : "transparent",
                  color: isLocked ? "#3a4060" : isActive ? "#a5b4fc" : "#7880a0",
                  fontWeight: isActive ? 600 : 500,
                  fontSize: "0.82rem",
                  border: isActive ? "1px solid rgba(99,102,241,0.2)" : "1px solid transparent",
                }}
                onClick={() => { setScreen(item.id); setSidebarOpen(false); }}
              >
                <span style={{ color: isLocked ? "#3a4060" : isActive ? "#6366f1" : "#4a5270" }}>{item.icon}</span>
                <span className="flex-1">{item.label}</span>
                {isLocked && (
                  <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: "rgba(255,255,255,0.04)", color: "#3a4060", fontSize: "0.65rem", fontWeight: 700, border: "1px solid rgba(255,255,255,0.06)" }}>
                    {item.requiredPlan === "pro" ? "Pro" : "Starter"}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Usage bar */}
      <div className="px-3 pb-2 shrink-0">
        <div className="px-3 py-3 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs" style={{ color: "#7880a0", fontWeight: 600 }}>Links</span>
            <PlanBadge plan={plan} />
          </div>
          <UsageMeter used={used} limit={linkLimit} compact />
          <p className="text-xs mt-1.5" style={{ color: "#4a5270" }}>{remaining.toLocaleString()} remaining</p>
        </div>
      </div>

      {/* Upgrade (non-pro) */}
      {plan !== "pro" && (
        <div className="px-3 pb-2 shrink-0">
          <button
            onClick={() => setScreen("plans")}
            className="w-full py-2.5 rounded-xl text-sm text-white flex items-center justify-center gap-1.5"
            style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, fontSize: "0.82rem", boxShadow: "0 0 16px rgba(99,102,241,0.2)" }}
          >
            <Zap size={13} />
            Upgrade plan
          </button>
        </div>
      )}

      {/* User */}
      <div className="px-3 py-4 flex items-center gap-2.5 shrink-0" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs text-white shrink-0" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}>{avatar}</div>
        <div className="flex-1 min-w-0">
          <p className="text-xs truncate" style={{ color: "#c4c9e2", fontWeight: 600 }}>{displayName}</p>
          <p className="text-xs truncate" style={{ color: "#4a5270" }}>{displayEmail}</p>
        </div>
        <button onClick={signOut} title="Sign out" style={{ color: "#4a5270" }}><LogOut size={14} /></button>
      </div>
    </>
  );

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: "#070c1b" }}>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex shrink-0 flex-col h-full" style={{ width: 220, background: "#0a1020", borderRight: "1px solid rgba(255,255,255,0.06)" }}>
        {navContent}
      </aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div className="flex flex-col h-full w-64 shrink-0" style={{ background: "#0a1020", borderRight: "1px solid rgba(255,255,255,0.06)" }}>
            {navContent}
          </div>
          <div className="flex-1" style={{ background: "rgba(0,0,0,0.6)" }} onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center gap-3 px-5 py-3.5 shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)", background: "rgba(7,12,27,0.9)", backdropFilter: "blur(12px)" }}>
          {/* Mobile menu btn */}
          <button className="md:hidden p-1.5 rounded-lg" style={{ color: "#7880a0" }} onClick={() => setSidebarOpen(true)}>
            <Menu size={18} />
          </button>

          {/* Search */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl flex-1 md:flex-none md:w-64" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}>
            <Search size={13} style={{ color: "#4a5270" }} />
            <input placeholder="Search links…" className="bg-transparent text-sm outline-none flex-1" style={{ color: "#c4c9e2", fontFamily: "Inter, sans-serif", fontSize: "0.82rem" }} />
          </div>

          {/* Usage pill */}
          <button
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg shrink-0"
            style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}
            onClick={() => { if (used >= linkLimit) setShowUpgradeModal(true); }}
          >
            <div className="w-1.5 h-1.5 rounded-full" style={{ background: used >= linkLimit * 0.95 ? "#ef4444" : used >= linkLimit * 0.8 ? "#fbbf24" : "#34d399" }} />
            <span className="text-xs" style={{ color: "#c4c9e2", fontWeight: 600 }}>{used.toLocaleString()} / {linkLimit.toLocaleString()} links</span>
          </button>

          <div className="flex-1" />

          <button style={{ color: "#4a5270", padding: "4px" }}><HelpCircle size={16} /></button>
          <button style={{ color: "#4a5270", padding: "4px" }}><Bell size={16} /></button>

          {/* Avatar menu */}
          <div className="relative">
            <button
              className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg"
              style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}
              onClick={() => setUserMenuOpen((o) => !o)}
            >
              <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}>{avatar}</div>
              <ChevronDown size={12} style={{ color: "#4a5270" }} />
            </button>
            {userMenuOpen && (
              <div
                className="absolute right-0 mt-1 w-48 rounded-xl py-1 z-30"
                style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 8px 32px rgba(0,0,0,0.4)", top: "100%" }}
              >
                {[
                  { label: "Account settings", action: () => { setScreen("settings"); setUserMenuOpen(false); } },
                  { label: "Billing & plans", action: () => { setScreen("billing"); setUserMenuOpen(false); } },
                  { label: "Sign out", action: () => { setUserMenuOpen(false); signOut(); } },
                ].map((item) => (
                  <button
                    key={item.label}
                    className="w-full text-left px-4 py-2 text-sm"
                    style={{ color: "#c4c9e2" }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.04)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    onClick={item.action}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {children}
        </div>
      </main>
    </div>
  );
}
