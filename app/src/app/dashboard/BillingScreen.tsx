import { useState } from "react";
import { useHydrate } from "../../lib/useHydrate";
import { useQuery, useMutation } from "@apollo/client";
import { Check, Zap, ArrowRight, ExternalLink } from "lucide-react";
import { UsageMeter, Toggle } from "./shared";
import { PLAN_PRICE } from "./types";
import type { DashboardCtx, Plan } from "./types";
import {
  PLANS, CREATE_CHECKOUT_SESSION, CREATE_PORTAL_SESSION,
  ME_AUTO_REFILL, UPDATE_AUTO_REFILL,
} from "../../graphql/operations";

interface BillingPlan {
  plan: string; interval: string; priceId: string | null;
  displayPrice: string; displayPerMonth: string; yearlyTotal: string | null;
  links: number; description: string; features: string[];
}

const PLAN_ORDER = ["FREE", "STARTER", "PRO"];

function toPlan(s: string): Plan {
  const lower = s.toLowerCase();
  if (lower === "free" || lower === "starter" || lower === "pro") return lower;
  return "free";
}

function fmtDate(raw: string | null): string {
  if (!raw) return "";
  const d = new Date(/^\d+$/.test(raw) ? Number(raw) : raw);
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// Only ever hand the browser off to Stripe — the URL comes from our own
// mutation, but validate the host so a compromised/unexpected response can't
// turn this into an open redirect.
function redirect(url?: string): string | null {
  if (!url) return "Missing redirect URL";
  try {
    const host = new URL(url).hostname;
    if (host === "stripe.com" || host.endsWith(".stripe.com")) {
      window.location.href = url;
      return null;
    }
    return `Unexpected redirect host: "${host}"`;
  } catch {
    return `Malformed redirect URL: "${url}"`;
  }
}

/* ─── Plans / Upgrade screen ─────────────────────────────────────────── */

// Statuses under which a live Stripe subscription still exists — mirrors the
// server-side guard in createCheckoutSession. Plan changes for these users go
// through the billing portal (proration-aware), never a second checkout.
const LIVE_SUB_STATUSES = ["ACTIVE", "TRIALING", "PAST_DUE", "UNPAID", "PAUSED"];

export function PlansScreen({ ctx }: { ctx: DashboardCtx }) {
  const currentPlan = ctx.plan;
  const [annual, setAnnual] = useState(false);
  const [redirectError, setRedirectError] = useState<string | null>(null);

  const { data, loading } = useQuery<{ plans: BillingPlan[] }>(PLANS);
  const [checkout, checkoutState] = useMutation<{ createCheckoutSession: { url: string } }>(CREATE_CHECKOUT_SESSION);
  const [portal, portalState] = useMutation<{ createPortalSession: { url: string } }>(CREATE_PORTAL_SESSION);

  const hasLivePaidSub = currentPlan !== "free" && LIVE_SUB_STATUSES.includes(ctx.status ?? "");

  const all = data?.plans ?? [];
  const visible = PLAN_ORDER
    .map((p) => {
      const entries = all.filter((e) => e.plan === p);
      if (p === "FREE") return entries[0];
      return entries.find((e) => e.interval === (annual ? "annual" : "monthly")) ?? entries[0];
    })
    .filter((p): p is BillingPlan => !!p);

  const handleSelect = async (p: BillingPlan) => {
    const pid = toPlan(p.plan);
    if (pid === currentPlan) return;
    setRedirectError(null);
    try {
      if (hasLivePaidSub || !p.priceId) {
        // Subscribed users change/cancel plans in the portal — the server
        // refuses checkout for them anyway (its throw is the backstop).
        const res = await portal();
        const redirectMsg = redirect(res.data?.createPortalSession.url);
        if (redirectMsg) { setRedirectError(redirectMsg); return; }
      } else {
        const res = await checkout({ variables: { priceId: p.priceId } });
        const redirectMsg = redirect(res.data?.createCheckoutSession.url);
        if (redirectMsg) { setRedirectError(redirectMsg); return; }
      }
    } catch { /* shown below */ }
  };

  const busy = checkoutState.loading || portalState.loading;
  const err = checkoutState.error || portalState.error;

  return (
    <div className="p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 style={{ fontSize: "1.3rem", fontWeight: 800, letterSpacing: "-0.03em", color: "#f0f2f8" }}>Plans</h1>
          <p className="text-sm mt-1" style={{ color: "#7880a0" }}>You're on the <strong style={{ color: "#c4c9e2", textTransform: "capitalize" }}>{currentPlan}</strong> plan.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm" style={{ color: annual ? "#4a5270" : "#c4c9e2", fontWeight: 500 }}>Monthly</span>
          <button onClick={() => setAnnual((a) => !a)} className="relative w-10 h-5 rounded-full" style={{ background: annual ? "#6366f1" : "rgba(255,255,255,0.1)" }}>
            <div className="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all" style={{ left: annual ? "22px" : "2px" }} />
          </button>
          <span className="text-sm" style={{ color: annual ? "#c4c9e2" : "#4a5270", fontWeight: 500 }}>
            Annual <span className="px-1.5 py-0.5 rounded text-xs" style={{ background: "rgba(52,211,153,0.1)", color: "#34d399", fontWeight: 700 }}>2 months free</span>
          </span>
        </div>
      </div>

      {err && <p className="text-sm mb-4" style={{ color: "#f87171" }}>{err.message}</p>}
      {redirectError && <p className="text-sm mb-4" style={{ color: "#f87171" }}>{redirectError}</p>}
      {loading ? (
        <p className="text-sm" style={{ color: "#7880a0" }}>Loading plans…</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {visible.map((plan) => {
            const pid = toPlan(plan.plan);
            const isCurrent = pid === currentPlan;
            const isStarter = pid === "starter";
            return (
              <div
                key={plan.plan}
                className="rounded-2xl p-5 flex flex-col relative"
                style={{
                  background: isStarter ? "linear-gradient(160deg, rgba(99,102,241,0.1), rgba(34,211,238,0.04))" : "#0d1528",
                  border: isCurrent ? "1px solid rgba(99,102,241,0.5)" : isStarter ? "1px solid rgba(99,102,241,0.3)" : "1px solid rgba(255,255,255,0.07)",
                  boxShadow: isStarter ? "0 0 40px rgba(99,102,241,0.1)" : undefined,
                }}
              >
                {isStarter && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="px-3 py-0.5 rounded-full text-xs whitespace-nowrap text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, fontSize: "0.68rem" }}>Most popular</span>
                  </div>
                )}
                {isCurrent && (
                  <div className="absolute top-3 right-3">
                    <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: "rgba(52,211,153,0.1)", color: "#34d399", fontWeight: 700, border: "1px solid rgba(52,211,153,0.2)" }}>Current</span>
                  </div>
                )}

                <h2 className="mb-1" style={{ fontWeight: 700, fontSize: "0.95rem", color: "#e8eaf4", textTransform: "capitalize" }}>{pid}</h2>
                <div className="flex items-baseline gap-1 mb-1">
                  <span style={{ fontSize: "2.2rem", fontWeight: 900, letterSpacing: "-0.04em", color: "#f0f2f8" }}>{plan.displayPerMonth.replace(/\/mo$/, "")}</span>
                  <span className="text-sm" style={{ color: "#4a5270" }}>/mo</span>
                </div>
                {annual && plan.yearlyTotal && pid !== "free" && (
                  <p className="text-xs mb-3" style={{ color: "#7880a0" }}>{plan.yearlyTotal} billed yearly</p>
                )}
                <p className="text-xs mb-4" style={{ color: "#7880a0" }}>{plan.description}</p>

                <ul className="space-y-2 mb-6 flex-1">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-center gap-2 text-sm" style={{ color: "#c4c9e2" }}>
                      <Check size={12} style={{ color: isStarter ? "#6366f1" : "#34d399", flexShrink: 0 }} />
                      {f}
                    </li>
                  ))}
                </ul>

                {isCurrent ? (
                  <div className="py-2.5 rounded-xl text-sm text-center" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#4a5270", fontWeight: 600 }}>
                    Current plan
                  </div>
                ) : !plan.priceId && !hasLivePaidSub && pid !== "free" ? (
                  // Checkout isn't wired yet (no Stripe price synced) and the
                  // user has nothing to manage in the portal — an honest
                  // disabled state instead of a button that errors.
                  <div className="py-2.5 rounded-xl text-sm text-center" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#4a5270", fontWeight: 600 }}>
                    Coming soon
                  </div>
                ) : (
                  <button
                    onClick={() => handleSelect(plan)}
                    disabled={busy}
                    className="w-full py-2.5 rounded-xl text-sm text-white"
                    style={{
                      background: pid === "free" ? "rgba(255,255,255,0.06)" : "linear-gradient(135deg, #6366f1, #22d3ee)",
                      color: pid === "free" ? "#7880a0" : "white",
                      fontWeight: 700,
                      border: pid === "free" ? "1px solid rgba(255,255,255,0.08)" : undefined,
                      boxShadow: pid !== "free" ? "0 0 20px rgba(99,102,241,0.25)" : undefined,
                      opacity: busy ? 0.6 : 1,
                    }}
                  >
                    {pid === "free" ? "Manage / downgrade" : hasLivePaidSub ? `Switch to ${pid}` : `Upgrade to ${pid}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ─── Auto-refill settings (Starter/Pro) ─────────────────────────────── */
function AutoRefillCard({ plan }: { plan: Plan }) {
  const { data } = useQuery<{ meAutoRefill: { enabled: boolean; thresholdPercent: number; refillPackLinks: number; maxMonthlySpend: number } | null }>(ME_AUTO_REFILL);
  const [updateAutoRefill, { loading }] = useMutation(UPDATE_AUTO_REFILL);

  const current = data?.meAutoRefill;
  const [enabled, setEnabled] = useState(false);
  const [threshold, setThreshold] = useState(80);
  const [maxSpend, setMaxSpend] = useState(20);

  // Hydrate local state once the server value arrives.
  useHydrate(current, (c) => {
    setEnabled(c.enabled);
    setThreshold(c.thresholdPercent || 80);
    setMaxSpend(c.maxMonthlySpend || 20);
  });

  // WARNING: Pack sizes and prices are hardcoded on the frontend. They must be
  // kept in sync with the server's Stripe product configuration and the `plans`
  // GraphQL query. See also: app/src/app/dashboard/types.ts.
  const packLinks = plan === "pro" ? 1250 : 500;
  const packPrice = plan === "pro" ? "$6.49" : "$4.49";

  const save = (next: { enabled?: boolean }) => {
    const value = { enabled: next.enabled ?? enabled, thresholdPercent: threshold, refillPackLinks: packLinks, maxMonthlySpend: maxSpend };
    updateAutoRefill({ variables: { input: value } }).catch(() => {});
  };

  return (
    <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h3 className="mb-1" style={{ color: "#e8eaf4", fontWeight: 700, fontSize: "0.95rem" }}>Auto-refill</h3>
          <p className="text-sm" style={{ color: "#7880a0" }}>Automatically buy a {packLinks.toLocaleString()}-link pack ({packPrice}) when you hit a usage threshold. Set max monthly spend to control costs.</p>
        </div>
        <Toggle checked={enabled} onChange={(v) => { setEnabled(v); save({ enabled: v }); }} />
      </div>

      {enabled && (
        <div className="space-y-4 pt-4" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
          <div>
            <label className="block text-xs mb-2" style={{ color: "#c4c9e2", fontWeight: 600 }}>Trigger threshold — {threshold}% usage</label>
            <input type="range" min={50} max={95} step={5} value={threshold} onChange={(e) => setThreshold(+e.target.value)} className="w-full" style={{ accentColor: "#6366f1" }} />
            <div className="flex justify-between mt-1"><span className="text-xs" style={{ color: "#4a5270" }}>50%</span><span className="text-xs" style={{ color: "#4a5270" }}>95%</span></div>
          </div>
          <div>
            <label className="block text-xs mb-2" style={{ color: "#c4c9e2", fontWeight: 600 }}>Max monthly spend on auto-refills</label>
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)", width: "fit-content" }}>
              <span style={{ color: "#4a5270" }}>$</span>
              <input type="number" value={maxSpend} onChange={(e) => setMaxSpend(+e.target.value)} className="bg-transparent text-sm outline-none w-16" style={{ color: "#e8eaf4" }} />
            </div>
            <p className="text-xs mt-1" style={{ color: "#4a5270" }}>Set to 0 to disable the cap. You'll only be charged when usage exceeds the threshold.</p>
          </div>
          <button onClick={() => save({})} disabled={loading} className="px-4 py-2 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, opacity: loading ? 0.6 : 1 }}>
            {loading ? "Saving…" : "Save settings"}
          </button>
        </div>
      )}
    </div>
  );
}

/* ─── Billing screen ─────────────────────────────────────────────────── */
export function BillingScreen({ ctx }: { ctx: DashboardCtx }) {
  const { plan, setScreen, used, allowance, status, currentPeriodEnd, cancelAtPeriodEnd } = ctx;
  const price = PLAN_PRICE[plan];
  const [redirectError, setRedirectError] = useState<string | null>(null);
  const [portal, { loading: portalLoading }] = useMutation<{ createPortalSession: { url: string } }>(CREATE_PORTAL_SESSION);

  const openPortal = async () => {
    setRedirectError(null);
    try {
      const res = await portal();
      const redirectMsg = redirect(res.data?.createPortalSession.url);
      if (redirectMsg) setRedirectError(redirectMsg);
    } catch { /* no-op */ }
  };

  const renewLine = plan === "free"
    ? "Free forever"
    : cancelAtPeriodEnd
      ? `Cancels on ${fmtDate(currentPeriodEnd)}`
      : currentPeriodEnd
        ? `Renews ${fmtDate(currentPeriodEnd)}`
        : status
          ? status.charAt(0) + status.slice(1).toLowerCase()
          : "";

  return (
    <div className="p-6 space-y-5">
      <h1 style={{ fontSize: "1.3rem", fontWeight: 800, letterSpacing: "-0.03em", color: "#f0f2f8" }}>Billing</h1>

      {redirectError && <p className="text-sm" style={{ color: "#f87171" }}>{redirectError}</p>}

      {/* Current plan card */}
      <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs mb-1" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Current plan</p>
            <div className="flex items-center gap-2 mb-1">
              <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "#f0f2f8", textTransform: "capitalize" }}>{plan}</h2>
              {plan !== "free" && (
                <span style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text", fontWeight: 900, fontSize: "1.2rem" }}>
                  ${price.monthly}/mo
                </span>
              )}
            </div>
            <p className="text-sm" style={{ color: "#7880a0" }}>{renewLine}</p>
          </div>
          <div className="flex gap-2 shrink-0">
            {plan !== "pro" && (
              <button onClick={() => setScreen("plans")} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}>
                <Zap size={13} /> Upgrade
              </button>
            )}
            {plan !== "free" && (
              <button onClick={openPortal} disabled={portalLoading} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2", fontWeight: 600, opacity: portalLoading ? 0.6 : 1 }}>
                <ExternalLink size={13} /> Manage billing
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Usage meter (live) */}
      <UsageMeter used={used} limit={allowance || 25} label="Links this billing period" />

      {/* Auto-refill */}
      {plan !== "free" && <AutoRefillCard plan={plan} />}

      {/* Invoices live in the Stripe portal */}
      {plan !== "free" && (
        <div className="rounded-2xl p-5 flex items-center justify-between gap-4" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
          <div>
            <h3 className="mb-1" style={{ color: "#e8eaf4", fontWeight: 700, fontSize: "0.95rem" }}>Invoices & payment method</h3>
            <p className="text-sm" style={{ color: "#7880a0" }}>View invoices, update your card, or cancel in the secure billing portal.</p>
          </div>
          <button onClick={openPortal} disabled={portalLoading} className="shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2", fontWeight: 600, opacity: portalLoading ? 0.6 : 1 }}>
            <ExternalLink size={13} /> Open portal
          </button>
        </div>
      )}
    </div>
  );
}

/* ─── Quota exceeded modal ───────────────────────────────────────────── */
export function QuotaExceededModal({ ctx }: { ctx: DashboardCtx }) {
  const { plan, setScreen, setShowUpgradeModal, used, allowance } = ctx;
  // WARNING: Upsell prices and feature lists are hardcoded on the frontend.
  // They must be kept in sync with the server's Stripe product configuration
  // and the `plans` GraphQL query. See also: app/src/app/dashboard/types.ts.
  const nextPlan = plan === "free" ? "Starter" : "Pro";
  const nextPrice = plan === "free" ? "$8.99" : "$38.99";
  const nextFeatures = plan === "free"
    ? ["1,000 links / month", "Full API + MCP server", "1 custom domain + SSL", "12-month analytics"]
    : ["7,500 links / month", "5 custom domains + SSL", "Webhooks", "24-month analytics"];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(6px)" }}>
      <div className="w-full max-w-md rounded-2xl overflow-hidden" style={{ background: "#0d1528", border: "1px solid rgba(99,102,241,0.3)", boxShadow: "0 0 80px rgba(99,102,241,0.2)" }}>
        <div className="p-6 text-center">
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", boxShadow: "0 0 24px rgba(99,102,241,0.4)" }}>
            <Zap size={20} className="text-white" />
          </div>
          <h2 className="mb-2" style={{ fontSize: "1.2rem", fontWeight: 800, color: "#f0f2f8", letterSpacing: "-0.03em" }}>
            You've hit your link limit
          </h2>
          <p className="text-sm mb-4" style={{ color: "#7880a0" }}>
            You've used <strong style={{ color: "#e8eaf4" }}>{used.toLocaleString()} / {allowance.toLocaleString()} links</strong> this month. Upgrade to keep creating.
          </p>

          <div className="p-4 rounded-xl mb-5" style={{ background: "rgba(99,102,241,0.06)", border: "1px solid rgba(99,102,241,0.2)" }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm" style={{ color: "#e8eaf4", fontWeight: 700 }}>{nextPlan}</span>
              <span style={{ color: "#6366f1", fontWeight: 900 }}>{nextPrice}/mo</span>
            </div>
            <ul className="space-y-1.5">
              {nextFeatures.map((f) => (
                <li key={f} className="flex items-center gap-2 text-xs" style={{ color: "#c4c9e2" }}>
                  <Check size={10} style={{ color: "#6366f1" }} />{f}
                </li>
              ))}
            </ul>
          </div>

          <button
            onClick={() => { setShowUpgradeModal(false); setScreen("plans"); }}
            className="w-full py-3 rounded-xl text-sm text-white mb-3"
            style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, boxShadow: "0 0 24px rgba(99,102,241,0.3)" }}
          >
            Upgrade to {nextPlan} <ArrowRight size={14} className="inline ml-1" />
          </button>
          <button onClick={() => setShowUpgradeModal(false)} className="text-xs" style={{ color: "#4a5270" }}>
            Dismiss — I'll wait until next month
          </button>
        </div>
      </div>
    </div>
  );
}
