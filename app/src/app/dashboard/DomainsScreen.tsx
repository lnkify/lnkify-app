import { useState } from "react";
import { useQuery, useMutation } from "@apollo/client";
import { Plus, Shield, Copy, Check, Globe, Trash2, RefreshCw } from "lucide-react";
import { LockedOverlay, ScreenHeader, EmptyState, Input, Modal } from "./shared";
import { PLAN_LIMITS } from "./types";
import type { DashboardCtx } from "./types";
import { GET_DOMAINS, ADD_DOMAIN, VERIFY_DOMAIN, DELETE_DOMAIN } from "../../graphql/operations";

interface DomainRow {
  id: string;
  hostname: string;
  verified: boolean;
  verifiedAt?: string | null;
  sslStatus: string | null;
  txtToken: string;
  createdAt: string;
}

function fmtDate(raw: string): string {
  const d = new Date(/^\d+$/.test(raw) ? Number(raw) : raw);
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

type AddStep = "enter" | "dns" | "success";

function AddDomainModal({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const [step, setStep] = useState<AddStep>("enter");
  const [host, setHost] = useState("");
  const [domain, setDomain] = useState<DomainRow | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);

  const [addDomain, addState] = useMutation<{ addDomain: DomainRow }>(ADD_DOMAIN);
  const [verifyDomain, verifyState] = useMutation<{ verifyDomain: DomainRow }>(VERIFY_DOMAIN);

  const copy = (val: string, key: string) => {
    navigator.clipboard.writeText(val);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const handleAdd = async () => {
    try {
      const res = await addDomain({ variables: { hostname: host } });
      if (res.data?.addDomain) { setDomain(res.data.addDomain); onChanged(); setStep("dns"); }
    } catch { /* shown via addState.error */ }
  };

  const handleVerify = async () => {
    if (!domain) return;
    setVerifyMsg(null);
    try {
      const res = await verifyDomain({ variables: { id: domain.id } });
      onChanged();
      if (res.data?.verifyDomain.verified) setStep("success");
      else setVerifyMsg("DNS record not found yet. It can take time to propagate — try again shortly.");
    } catch (e) {
      setVerifyMsg(e instanceof Error ? e.message : "Verification failed.");
    }
  };

  return (
    <Modal onClose={onClose} title="Add custom domain">
      <div className="p-6">
        {step === "enter" && (
          <div className="space-y-4">
            <p className="text-sm" style={{ color: "#7880a0" }}>Enter the hostname you want to use for short links. You'll need to add a DNS record to verify ownership.</p>
            <Input label="Hostname" placeholder="go.yourbrand.com" value={host} onChange={setHost} mono />
            {addState.error && <p className="text-xs" style={{ color: "#f87171" }}>{addState.error.message}</p>}
            <button
              disabled={!host || addState.loading}
              onClick={handleAdd}
              className="w-full py-2.5 rounded-xl text-sm text-white"
              style={{ background: host ? "linear-gradient(135deg, #6366f1, #22d3ee)" : "rgba(255,255,255,0.06)", fontWeight: 700, opacity: host && !addState.loading ? 1 : 0.5 }}
            >
              {addState.loading ? "Adding…" : "Continue"}
            </button>
          </div>
        )}

        {step === "dns" && domain && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl" style={{ background: "rgba(99,102,241,0.06)", border: "1px solid rgba(99,102,241,0.15)" }}>
              <p className="text-xs mb-1" style={{ color: "#a5b4fc", fontWeight: 600 }}>Add this DNS record to verify <span style={{ fontFamily: "JetBrains Mono, monospace" }}>{domain.hostname}</span></p>
            </div>
            <div className="rounded-xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.08)" }}>
              <div className="grid grid-cols-3 gap-2 px-4 py-2" style={{ background: "rgba(255,255,255,0.03)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                {["Type","Host","Value"].map((h) => <p key={h} className="text-xs" style={{ color: "#4a5270", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>{h}</p>)}
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3 items-center">
                <span className="text-xs px-2 py-0.5 rounded w-fit" style={{ background: "rgba(99,102,241,0.1)", color: "#a5b4fc", fontWeight: 700 }}>TXT</span>
                <div className="flex items-center gap-1">
                  <span className="text-xs" style={{ color: "#c4c9e2", fontFamily: "JetBrains Mono, monospace" }}>_lnkify-verify</span>
                  <button onClick={() => copy("_lnkify-verify", "host")} style={{ color: copied === "host" ? "#34d399" : "#4a5270" }}><Copy size={11} /></button>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-xs truncate" style={{ color: "#c4c9e2", fontFamily: "JetBrains Mono, monospace" }}>{domain.txtToken}</span>
                  <button onClick={() => copy(domain.txtToken, "token")} style={{ color: copied === "token" ? "#34d399" : "#4a5270" }}><Copy size={11} /></button>
                </div>
              </div>
            </div>
            <p className="text-xs" style={{ color: "#4a5270" }}>DNS changes can take up to 48 hours to propagate. Click "Verify" once you've added the record.</p>
            {verifyMsg && <p className="text-xs" style={{ color: "#fbbf24" }}>{verifyMsg}</p>}
            <div className="flex gap-2">
              <button onClick={onClose} className="flex-1 py-2.5 rounded-xl text-sm" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2", fontWeight: 600 }}>Later</button>
              <button onClick={handleVerify} disabled={verifyState.loading} className="flex-1 py-2.5 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, opacity: verifyState.loading ? 0.6 : 1 }}>
                {verifyState.loading ? "Verifying…" : "Verify now"}
              </button>
            </div>
          </div>
        )}

        {step === "success" && domain && (
          <div className="text-center py-6">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4" style={{ background: "rgba(52,211,153,0.12)", border: "1px solid rgba(52,211,153,0.25)" }}>
              <Check size={20} style={{ color: "#34d399" }} />
            </div>
            <h3 className="mb-2" style={{ color: "#f0f2f8", fontWeight: 700, fontSize: "1rem" }}>Domain verified!</h3>
            <p className="text-sm mb-2" style={{ color: "#7880a0" }}><span style={{ fontFamily: "JetBrains Mono, monospace", color: "#c4c9e2" }}>{domain.hostname}</span> is active and SSL is being issued.</p>
            <p className="text-xs mb-6" style={{ color: "#4a5270" }}>SSL certificate will be ready within a few minutes.</p>
            <button onClick={onClose} className="px-6 py-2.5 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}>Done</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function DomainsScreen({ ctx }: { ctx: DashboardCtx }) {
  const { plan, setScreen } = ctx;
  const limits = PLAN_LIMITS[plan];
  const [showAdd, setShowAdd] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const isLocked = limits.domains === 0;

  const { data, loading, error, refetch } = useQuery<{ domains: DomainRow[] }>(GET_DOMAINS, { skip: isLocked });
  const domains = data?.domains ?? [];
  const [verifyDomain] = useMutation(VERIFY_DOMAIN);
  const [deleteDomain] = useMutation(DELETE_DOMAIN);

  const used = domains.length;
  const allowance = limits.domains;

  const handleRetry = async (id: string) => {
    try { await verifyDomain({ variables: { id } }); refetch(); ctx.refetchUsage(); } catch { /* no-op */ }
  };
  const handleDelete = async (id: string) => {
    if (!confirm("Remove this domain? Links using it will stop resolving.")) return;
    try { await deleteDomain({ variables: { id } }); refetch(); ctx.refetchUsage(); } catch { /* no-op */ }
  };

  return (
    <div className="p-6 relative">
      {isLocked && (
        <div className="absolute inset-4 z-20">
          <LockedOverlay
            requiredPlan="starter"
            reason="Custom domains are available on Starter and Pro plans. Use your own branded domain for every short link."
            onUpgrade={() => setScreen("plans")}
          />
        </div>
      )}

      <ScreenHeader
        title="Domains"
        desc={isLocked ? "Bring your own domain to brand every link." : `${used} of ${allowance} domain${allowance === 1 ? "" : "s"} used`}
        action={
          !isLocked && (
            <button
              onClick={() => setShowAdd(true)}
              disabled={used >= allowance}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm text-white"
              style={{ background: used >= allowance ? "rgba(255,255,255,0.06)" : "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, opacity: used >= allowance ? 0.5 : 1 }}
            >
              <Plus size={14} /> Add domain
            </button>
          )
        }
      />

      {/* Entitlement bar */}
      {!isLocked && allowance > 0 && (
        <div className="mb-5 p-3 rounded-xl flex items-center gap-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="flex-1">
            <div className="flex justify-between mb-1.5">
              <span className="text-xs" style={{ color: "#7880a0" }}>Domains used</span>
              <span className="text-xs" style={{ color: "#6366f1", fontWeight: 700 }}>{used} / {allowance}</span>
            </div>
            <div className="h-1.5 rounded-full" style={{ background: "rgba(255,255,255,0.06)" }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, (used / allowance) * 100)}%`, background: "linear-gradient(90deg, #6366f1, #22d3ee)" }} />
            </div>
          </div>
          {used >= allowance && (
            <button onClick={() => setScreen("plans")} className="text-xs px-3 py-1.5 rounded-lg shrink-0" style={{ background: "rgba(99,102,241,0.1)", color: "#a5b4fc", fontWeight: 600, border: "1px solid rgba(99,102,241,0.2)" }}>
              Upgrade for more
            </button>
          )}
        </div>
      )}

      {isLocked ? null : loading ? (
        <p className="text-sm px-1 py-6" style={{ color: "#7880a0" }}>Loading domains…</p>
      ) : error ? (
        <p className="text-sm px-1 py-6" style={{ color: "#f87171" }}>{error.message}</p>
      ) : domains.length === 0 ? (
        <EmptyState
          icon={<Globe size={20} />}
          title="No custom domains"
          desc="Add a domain like go.yourbrand.com to brand every short link you create."
          cta="Add domain"
          onCta={() => setShowAdd(true)}
        />
      ) : (
        <div className="rounded-2xl overflow-hidden" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
          {domains.map((d, i) => (
            <div key={d.id} className="flex items-center gap-4 px-5 py-4" style={{ borderBottom: i < domains.length - 1 ? "1px solid rgba(255,255,255,0.05)" : undefined }}>
              <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: d.verified ? "rgba(52,211,153,0.1)" : "rgba(251,191,36,0.1)", border: `1px solid ${d.verified ? "rgba(52,211,153,0.2)" : "rgba(251,191,36,0.2)"}` }}>
                <Globe size={14} style={{ color: d.verified ? "#34d399" : "#fbbf24" }} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <p className="text-sm" style={{ color: "#e8eaf4", fontWeight: 600, fontFamily: "JetBrains Mono, monospace" }}>{d.hostname}</p>
                  <span className="text-xs px-2 py-0.5 rounded" style={{ background: d.verified ? "rgba(52,211,153,0.1)" : "rgba(251,191,36,0.1)", color: d.verified ? "#34d399" : "#fbbf24", fontWeight: 600 }}>
                    {d.verified ? "Active" : "Pending DNS"}
                  </span>
                  {d.verified && d.sslStatus && (
                    <span className="text-xs px-2 py-0.5 rounded flex items-center gap-1" style={{ background: "rgba(99,102,241,0.08)", color: "#a5b4fc", fontWeight: 600 }}>
                      <Shield size={9} /> SSL
                    </span>
                  )}
                </div>
                <p className="text-xs" style={{ color: "#4a5270" }}>Added {fmtDate(d.createdAt)}</p>
              </div>
              <div className="flex items-center gap-1">
                {!d.verified && (
                  <button onClick={() => handleRetry(d.id)} className="p-2 rounded-lg" style={{ color: "#7880a0" }} title="Retry verification"><RefreshCw size={13} /></button>
                )}
                <button onClick={() => { navigator.clipboard.writeText(d.hostname); setCopied(d.id); setTimeout(() => setCopied(null), 1500); }} className="p-2 rounded-lg" style={{ color: copied === d.id ? "#34d399" : "#4a5270" }} title="Copy">
                  <Copy size={13} />
                </button>
                <button onClick={() => handleDelete(d.id)} className="p-2 rounded-lg" style={{ color: "#4a5270" }} title="Remove"><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAdd && <AddDomainModal onClose={() => { setShowAdd(false); refetch(); ctx.refetchUsage(); }} onChanged={() => { refetch(); ctx.refetchUsage(); }} />}
    </div>
  );
}
