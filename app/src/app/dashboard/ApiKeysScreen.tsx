import { useState } from "react";
import { useQuery, useMutation } from "@apollo/client";
import { Plus, Copy, Trash2, Eye, EyeOff, Check } from "lucide-react";
import { LockedOverlay, ScreenHeader, Modal, Input } from "./shared";
import type { DashboardCtx } from "./types";
import { GET_API_KEYS, CREATE_API_KEY, REVOKE_API_KEY } from "../../graphql/operations";
import { API_URL as API_BASE_URL } from "../../lib/config";

interface ApiKeyRow {
  id: string;
  label: string;
  prefix: string;
  last4: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

function fmtDate(raw: string | null): string {
  if (!raw) return "Never";
  const d = new Date(/^\d+$/.test(raw) ? Number(raw) : raw);
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function expiryToISO(choice: string): string | null {
  if (choice === "never") return null;
  const days = choice === "30d" ? 30 : choice === "90d" ? 90 : 365;
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

function CreateKeyModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [label, setLabel] = useState("");
  const [expiry, setExpiry] = useState("never");
  const [showKey, setShowKey] = useState(true);
  const [copied, setCopied] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);

  const [createApiKey, { loading, error }] = useMutation<{ createApiKey: { secret: string } }>(CREATE_API_KEY);

  const handleCreate = async () => {
    try {
      const res = await createApiKey({ variables: { label, expiresAt: expiryToISO(expiry) } });
      const s = res.data?.createApiKey.secret;
      if (s) { setSecret(s); onCreated(); }
    } catch {
      // shown via error
    }
  };

  const handleCopy = () => {
    if (!secret) return;
    navigator.clipboard.writeText(secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (secret) {
    return (
      <Modal onClose={onClose} title="API key created">
        <div className="p-6">
          <div className="p-4 rounded-xl mb-4" style={{ background: "rgba(251,191,36,0.06)", border: "1px solid rgba(251,191,36,0.2)" }}>
            <p className="text-xs mb-2" style={{ color: "#d97706", fontWeight: 600 }}>⚠️ Copy this key now — it won't be shown again.</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs break-all" style={{ color: "#fbbf24", fontFamily: "JetBrains Mono, monospace" }}>
                {showKey ? secret : "•".repeat(secret.length)}
              </code>
              <button onClick={() => setShowKey((s) => !s)} style={{ color: "#7880a0", flexShrink: 0 }}>
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          <button
            onClick={handleCopy}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm mb-3"
            style={{ background: copied ? "rgba(52,211,153,0.1)" : "rgba(99,102,241,0.1)", border: `1px solid ${copied ? "rgba(52,211,153,0.25)" : "rgba(99,102,241,0.25)"}`, color: copied ? "#34d399" : "#a5b4fc", fontWeight: 700 }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied!" : "Copy API key"}
          </button>
          <button onClick={onClose} className="w-full py-2.5 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}>Done</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal onClose={onClose} title="Create API key">
      <div className="p-6 space-y-4">
        <Input label="Label" placeholder="e.g. Production, CI/CD" value={label} onChange={setLabel} />
        <div>
          <label className="block text-xs mb-2" style={{ color: "#c4c9e2", fontWeight: 600 }}>Expiry</label>
          <select value={expiry} onChange={(e) => setExpiry(e.target.value)} className="w-full px-3 py-2.5 rounded-xl text-sm outline-none" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)", color: "#e8eaf4" }}>
            <option value="never">Never</option>
            <option value="30d">30 days</option>
            <option value="90d">90 days</option>
            <option value="1y">1 year</option>
          </select>
        </div>
        <p className="text-xs" style={{ color: "#4a5270" }}>Keys authenticate API and MCP requests as <code style={{ color: "#7880a0", fontFamily: "JetBrains Mono, monospace" }}>Authorization: Bearer lf_live_…</code></p>
        {error && <p className="text-xs" style={{ color: "#f87171" }}>{error.message}</p>}
        <div className="flex gap-2 pt-2">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl text-sm" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2", fontWeight: 600 }}>Cancel</button>
          <button disabled={!label || loading} onClick={handleCreate} className="flex-1 py-2.5 rounded-xl text-sm text-white" style={{ background: label ? "linear-gradient(135deg, #6366f1, #22d3ee)" : "rgba(255,255,255,0.06)", fontWeight: 700, opacity: label && !loading ? 1 : 0.5 }}>
            {loading ? "Creating…" : "Create key"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function ApiKeysScreen({ ctx }: { ctx: DashboardCtx }) {
  const { plan, setScreen } = ctx;
  const isLocked = plan === "free";
  const [showCreate, setShowCreate] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data, loading, error, refetch } = useQuery<{ getApiKeys: ApiKeyRow[] }>(GET_API_KEYS, { skip: isLocked });
  const keys = data?.getApiKeys ?? [];
  const [revokeApiKey] = useMutation(REVOKE_API_KEY);

  const copy = (id: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleRevoke = async (id: string) => {
    if (!confirm("Revoke this key? Apps using it will stop working immediately.")) return;
    try {
      await revokeApiKey({ variables: { id } });
      refetch();
    } catch {
      // no-op
    }
  };

  return (
    <div className="p-6 relative">
      {isLocked && (
        <div className="absolute inset-4 z-20">
          <LockedOverlay
            requiredPlan="starter"
            reason="API keys let you create, manage, and analyze links programmatically via our GraphQL API. Upgrade to unlock the full API."
            onUpgrade={() => setScreen("plans")}
          />
        </div>
      )}

      <ScreenHeader
        title="API Keys"
        desc="Authenticate your API requests. Keys are shown once — store them securely."
        action={
          <button onClick={() => setShowCreate(true)} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}>
            <Plus size={14} /> Create key
          </button>
        }
      />

      {/* API base URL */}
      <div className="mb-5 p-4 rounded-2xl flex items-center gap-3" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
        <div>
          <p className="text-xs mb-1" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.04em", textTransform: "uppercase" }}>API base URL</p>
          <code className="text-sm" style={{ color: "#a5b4fc", fontFamily: "JetBrains Mono, monospace" }}>{API_BASE_URL}</code>
        </div>
        <button onClick={() => copy("base", API_BASE_URL)} className="ml-auto p-2 rounded-lg" style={{ color: copiedId === "base" ? "#34d399" : "#4a5270" }}>
          <Copy size={14} />
        </button>
      </div>

      {/* Keys table */}
      {loading ? (
        <p className="text-sm px-1 py-6" style={{ color: "#7880a0" }}>Loading keys…</p>
      ) : error ? (
        <p className="text-sm px-1 py-6" style={{ color: "#f87171" }}>{error.message}</p>
      ) : keys.length === 0 ? (
        <p className="text-sm px-1 py-6" style={{ color: "#4a5270" }}>No API keys yet. Create one to start using the API.</p>
      ) : (
        <div className="rounded-2xl overflow-hidden" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
          <div className="grid grid-cols-12 gap-2 px-5 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            {["Label","Key","Last used","Expires",""].map((h, i) => (
              <p key={i} className={`text-xs ${i === 0 ? "col-span-3" : i === 1 ? "col-span-4" : i === 2 ? "col-span-2" : i === 3 ? "col-span-2" : "col-span-1"}`} style={{ color: "#4a5270", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>{h}</p>
            ))}
          </div>
          {keys.map((k, i) => (
            <div key={k.id} className="grid grid-cols-12 gap-2 items-center px-5 py-3.5" style={{ borderBottom: i < keys.length - 1 ? "1px solid rgba(255,255,255,0.04)" : undefined }}>
              <p className="col-span-3 text-sm" style={{ color: "#e8eaf4", fontWeight: 600 }}>{k.label}</p>
              <div className="col-span-4 flex items-center gap-1.5">
                <code className="text-xs" style={{ color: "#c4c9e2", fontFamily: "JetBrains Mono, monospace" }}>{k.prefix}•••{k.last4}</code>
                <button onClick={() => copy(k.id, k.prefix + "•••" + k.last4)} style={{ color: copiedId === k.id ? "#34d399" : "#4a5270" }}><Copy size={11} /></button>
              </div>
              <p className="col-span-2 text-xs" style={{ color: "#4a5270" }}>{fmtDate(k.lastUsedAt)}</p>
              <p className="col-span-2 text-xs" style={{ color: "#4a5270" }}>{fmtDate(k.expiresAt)}</p>
              <div className="col-span-1 flex justify-end">
                <button onClick={() => handleRevoke(k.id)} className="p-1.5 rounded-lg" style={{ color: "#4a5270" }} title="Revoke"><Trash2 size={12} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && <CreateKeyModal onClose={() => setShowCreate(false)} onCreated={refetch} />}
    </div>
  );
}
