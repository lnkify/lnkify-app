import { Lock, TrendingUp, TrendingDown, ArrowRight } from "lucide-react";
import type { Plan } from "./types";

/* ─── Gradient text ─────────────────────────────────────────────────── */
export function GradientText({ children }: { children: React.ReactNode }) {
  return (
    <span style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text" }}>
      {children}
    </span>
  );
}

/* ─── Plan badge ─────────────────────────────────────────────────────── */
export function PlanBadge({ plan }: { plan: Plan }) {
  const cfg = {
    free:    { label: "Free",    bg: "rgba(255,255,255,0.06)", color: "#7880a0", border: "rgba(255,255,255,0.1)" },
    starter: { label: "Starter", bg: "rgba(99,102,241,0.12)",  color: "#a5b4fc", border: "rgba(99,102,241,0.25)" },
    pro:     { label: "Pro",     bg: "rgba(34,211,238,0.1)",   color: "#22d3ee", border: "rgba(34,211,238,0.25)" },
  }[plan];
  return (
    <span
      className="px-2 py-0.5 rounded-md text-xs"
      style={{ background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.border}`, fontWeight: 700, letterSpacing: "0.04em" }}
    >
      {cfg.label}
    </span>
  );
}

/* ─── Usage meter ───────────────────────────────────────────────────── */
export function UsageMeter({ used, limit, label, compact = false }: { used: number; limit: number; label?: string; compact?: boolean }) {
  const pct = Math.min(100, Math.round((used / limit) * 100));
  const isAmber = pct >= 80;
  const isDanger = pct >= 95;
  const grad = isDanger
    ? "linear-gradient(90deg, #f472b6, #ef4444)"
    : isAmber
    ? "linear-gradient(90deg, #fbbf24, #f97316)"
    : "linear-gradient(90deg, #6366f1, #22d3ee)";
  const textColor = isDanger ? "#f472b6" : isAmber ? "#fbbf24" : "#6366f1";

  if (compact) {
    return (
      <div className="flex items-center gap-2">
        <div className="flex-1 h-1.5 rounded-full" style={{ background: "rgba(255,255,255,0.06)" }}>
          <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: grad }} />
        </div>
        <span className="text-xs shrink-0" style={{ color: textColor, fontWeight: 700 }}>{used.toLocaleString()} / {limit.toLocaleString()}</span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>{label ?? "Usage"}</p>
        <span className="text-xs" style={{ color: textColor, fontWeight: 700 }}>{pct}%</span>
      </div>
      <div className="flex items-baseline gap-1 mb-3">
        <span style={{ fontSize: "1.8rem", fontWeight: 800, letterSpacing: "-0.03em", color: "#f0f2f8" }}>{used.toLocaleString()}</span>
        <span className="text-sm" style={{ color: "#4a5270" }}>/ {limit.toLocaleString()} links this month</span>
      </div>
      <div className="h-2 rounded-full" style={{ background: "rgba(255,255,255,0.06)" }}>
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: grad }} />
      </div>
      <p className="text-xs mt-2" style={{ color: "#4a5270" }}>{(limit - used).toLocaleString()} remaining this billing period</p>
    </div>
  );
}

/* ─── Stat card ─────────────────────────────────────────────────────── */
export function StatCard({ label, value, delta, up, sub }: { label: string; value: string; delta?: string; up?: boolean; sub?: string }) {
  return (
    <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
      <p className="text-xs mb-3" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>{label}</p>
      <p className="mb-0.5" style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.04em", color: "#f0f2f8" }}>{value}</p>
      {sub && <p className="text-xs mb-2" style={{ color: "#4a5270" }}>{sub}</p>}
      {delta && (
        <div className="flex items-center gap-1">
          {up ? <TrendingUp size={11} style={{ color: "#34d399" }} /> : <TrendingDown size={11} style={{ color: "#f472b6" }} />}
          <span className="text-xs" style={{ color: up ? "#34d399" : "#f472b6", fontWeight: 600 }}>{delta}</span>
          <span className="text-xs" style={{ color: "#4a5270" }}>vs last period</span>
        </div>
      )}
    </div>
  );
}

/* ─── Locked overlay ────────────────────────────────────────────────── */
export function LockedOverlay({
  requiredPlan,
  reason,
  onUpgrade,
}: {
  requiredPlan: "starter" | "pro";
  reason: string;
  onUpgrade: () => void;
}) {
  const planLabel = requiredPlan === "pro" ? "Pro" : "Starter";
  const planColor = requiredPlan === "pro" ? "#22d3ee" : "#6366f1";
  return (
    <div
      className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl"
      style={{ background: "rgba(7,12,27,0.82)", backdropFilter: "blur(6px)" }}
    >
      <div
        className="text-center px-8 py-8 rounded-2xl max-w-sm mx-4"
        style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.09)", boxShadow: "0 0 40px rgba(0,0,0,0.4)" }}
      >
        <div
          className="w-11 h-11 rounded-xl flex items-center justify-center mx-auto mb-4"
          style={{ background: `rgba(${requiredPlan === "pro" ? "34,211,238" : "99,102,241"},0.12)`, border: `1px solid rgba(${requiredPlan === "pro" ? "34,211,238" : "99,102,241"},0.25)` }}
        >
          <Lock size={18} style={{ color: planColor }} />
        </div>
        <h3 className="mb-2" style={{ fontSize: "1rem", fontWeight: 700, color: "#e8eaf4" }}>
          {planLabel} feature
        </h3>
        <p className="text-sm mb-5 leading-relaxed" style={{ color: "#7880a0" }}>{reason}</p>
        <button
          onClick={onUpgrade}
          className="w-full py-2.5 rounded-xl text-sm text-white inline-flex items-center justify-center gap-2"
          style={{
            background: requiredPlan === "pro" ? "linear-gradient(135deg, #6366f1, #22d3ee)" : "linear-gradient(135deg, #6366f1, #22d3ee)",
            fontWeight: 700,
            boxShadow: "0 0 20px rgba(99,102,241,0.3)",
          }}
        >
          Upgrade to {planLabel}
          <ArrowRight size={14} />
        </button>
      </div>
    </div>
  );
}

/* ─── Empty state ───────────────────────────────────────────────────── */
export function EmptyState({ icon, title, desc, cta, onCta }: { icon: React.ReactNode; title: string; desc: string; cta?: string; onCta?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4" style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.2)", color: "#6366f1" }}>
        {icon}
      </div>
      <h3 className="mb-2" style={{ color: "#e8eaf4", fontWeight: 700, fontSize: "1rem" }}>{title}</h3>
      <p className="text-sm mb-6 max-w-xs" style={{ color: "#7880a0" }}>{desc}</p>
      {cta && onCta && (
        <button
          onClick={onCta}
          className="px-5 py-2.5 rounded-xl text-sm text-white"
          style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}
        >
          {cta}
        </button>
      )}
    </div>
  );
}

/* ─── Section header ────────────────────────────────────────────────── */
export function ScreenHeader({ title, desc, action }: { title: string; desc?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 mb-6">
      <div>
        <h1 style={{ fontSize: "1.3rem", fontWeight: 800, letterSpacing: "-0.03em", color: "#f0f2f8" }}>{title}</h1>
        {desc && <p className="text-sm mt-1" style={{ color: "#7880a0" }}>{desc}</p>}
      </div>
      {action}
    </div>
  );
}

/* ─── Modal wrapper ─────────────────────────────────────────────────── */
export function Modal({ children, onClose, title, wide }: { children: React.ReactNode; onClose: () => void; title: string; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(4px)" }}>
      <div
        className="w-full rounded-2xl overflow-hidden flex flex-col"
        style={{ maxWidth: wide ? 760 : 520, maxHeight: "90vh", background: "#0d1528", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 0 80px rgba(0,0,0,0.6)" }}
      >
        <div className="flex items-center justify-between px-6 py-4 shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
          <h2 style={{ fontWeight: 700, fontSize: "1rem", color: "#f0f2f8" }}>{title}</h2>
          <button onClick={onClose} style={{ color: "#4a5270", fontSize: "1.2rem", lineHeight: 1 }}>✕</button>
        </div>
        <div className="overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

/* ─── Input ─────────────────────────────────────────────────────────── */
export function Input({ label, placeholder, value, onChange, mono, error, hint, prefix, type }: {
  label?: string; placeholder?: string; value?: string; onChange?: (v: string) => void;
  mono?: boolean; error?: string; hint?: string; prefix?: string; type?: string;
}) {
  return (
    <div>
      {label && <label className="block text-xs mb-1.5" style={{ color: "#c4c9e2", fontWeight: 600 }}>{label}</label>}
      <div className="flex items-center rounded-xl overflow-hidden" style={{ background: "rgba(255,255,255,0.04)", border: `1px solid ${error ? "#ef4444" : "rgba(255,255,255,0.09)"}` }}>
        {prefix && <span className="px-3 text-xs border-r" style={{ color: "#4a5270", borderColor: "rgba(255,255,255,0.07)", whiteSpace: "nowrap" }}>{prefix}</span>}
        <input
          type={type ?? "text"}
          value={value ?? ""}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder}
          className="flex-1 px-3 py-2.5 bg-transparent text-sm outline-none"
          style={{ color: "#e8eaf4", fontFamily: mono ? "JetBrains Mono, monospace" : "Inter, sans-serif" }}
        />
      </div>
      {error && <p className="text-xs mt-1" style={{ color: "#ef4444" }}>{error}</p>}
      {hint && !error && <p className="text-xs mt-1" style={{ color: "#4a5270" }}>{hint}</p>}
    </div>
  );
}

/* ─── Toggle ────────────────────────────────────────────────────────── */
export function Toggle({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label?: string; desc?: string }) {
  return (
    <div className="flex items-start gap-3">
      <button
        className="mt-0.5 relative w-9 h-5 rounded-full shrink-0 transition-colors"
        style={{ background: checked ? "#6366f1" : "rgba(255,255,255,0.1)" }}
        onClick={() => onChange(!checked)}
      >
        <div className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all" style={{ left: checked ? "18px" : "2px" }} />
      </button>
      {(label || desc) && (
        <div>
          {label && <p className="text-sm" style={{ color: "#c4c9e2", fontWeight: 500 }}>{label}</p>}
          {desc && <p className="text-xs mt-0.5" style={{ color: "#4a5270" }}>{desc}</p>}
        </div>
      )}
    </div>
  );
}
