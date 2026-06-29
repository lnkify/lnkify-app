import { useState, useEffect } from "react";
import { useHydrate } from "../../lib/useHydrate";
import {
  Plus, Copy, Edit2, QrCode, Trash2, Search, Filter,
  Link2, ChevronLeft, ChevronRight,
  Globe, Monitor, Map as MapIcon, ArrowLeft,
  Check, Plus as PlusIcon, Grip, Clock,
} from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip,
  ResponsiveContainer,
} from "recharts";
import { useQuery, useMutation } from "@apollo/client";
import { StatCard, ScreenHeader, Modal, Input, Toggle, EmptyState } from "./shared";
import type { DashboardCtx } from "./types";
import {
  GET_LNKIFY_CONNECTION, CREATE_LNKIFY, UPDATE_LNKIFIES, DELETE_LNKIFIES,
  GET_DOMAINS, GET_LNKIFY_QR, GET_LNKIFY_DETAIL,
} from "../../graphql/operations";
import { PUBLIC_HOST } from "../../lib/config";

/* ─── Link row shape (one template row anchors the type) ─────────────── */
const EMPTY_TAGS: string[] = [];
const NO_BADGE: string | null = null;
const _LINKS = [
  { id: "1", short: `${PUBLIC_HOST}/example`, dest: "https://example.com", clicks: 0, qrScans: 0, created: "Jun 1, 2025", domain: PUBLIC_HOST, tags: EMPTY_TAGS, badge: NO_BADGE },
];
type LinkRow = (typeof _LINKS)[0];

interface LnkifyNode {
  id: string;
  lnkify: string;
  target: string;
  hitCount: number;
  createdAt: string;
  domain?: { hostname: string } | null;
}

// The API's createdAt is a String — may be ISO or epoch-ms. Parse defensively.
function formatCreated(raw: string): string {
  const d = new Date(/^\d+$/.test(raw) ? Number(raw) : raw);
  return Number.isNaN(d.getTime())
    ? raw
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function toRow(n: LnkifyNode): LinkRow {
  const host = n.domain?.hostname ?? PUBLIC_HOST;
  return {
    id: n.id,
    short: `${host}/${n.lnkify}`,
    dest: n.target,
    clicks: n.hitCount,
    qrScans: 0,
    created: formatCreated(n.createdAt),
    domain: host,
    tags: [],
    badge: null,
  };
}

/* ─── Routing-rule types (match the server: country | device | time) ──── */
type RuleType = "country" | "device" | "time";
interface RuleDraft { id: number; type: RuleType; value: string; target: string }

function parseRuleType(s: string): RuleType {
  if (s === "country" || s === "device" || s === "time") return s;
  return "country";
}

/* ─── Real QR panel (server-rendered SVG + PNG, with working downloads) ── */
function QRPanel({ id, slug, host }: { id: string; slug: string; host: string }) {
  const { data, loading, error } = useQuery<{
    getLnkifyInfo: { id: string; lnkify: string; svg: string | null; png: string | null } | null;
  }>(GET_LNKIFY_QR, { variables: { id } });

  const info = data?.getLnkifyInfo;
  // Only trust well-formed image data URLs as <img src> (defense in depth even
  // though these originate from our own server resolver).
  const svg = info?.svg?.startsWith("data:image/svg+xml") ? info.svg : null;
  const png = info?.png?.startsWith("data:image/png") ? info.png : null;
  const filename = slug || info?.lnkify || "link";

  return (
    <div className="flex flex-col items-center gap-4">
      {loading && <p className="text-sm" style={{ color: "#7880a0" }}>Generating…</p>}
      {error && <p className="text-sm" style={{ color: "#f87171" }}>{error.message}</p>}
      {svg && (
        <>
          <div className="p-4 rounded-2xl" style={{ background: "#fff" }}>
            <img src={svg} alt={`QR code for ${filename}`} width={200} height={200} />
          </div>
          <p className="text-center text-xs" style={{ color: "#4a5270", fontFamily: "JetBrains Mono, monospace" }}>{host}/{filename}</p>
          <div className="flex gap-2">
            <a href={svg} download={`${filename}-qr.svg`} className="px-4 py-2 rounded-xl text-xs" style={{ background: "rgba(99,102,241,0.1)", color: "#a5b4fc", fontWeight: 600, border: "1px solid rgba(99,102,241,0.2)" }}>
              Download SVG
            </a>
            {png && (
              <a href={png} download={`${filename}-qr.png`} className="px-4 py-2 rounded-xl text-xs" style={{ background: "rgba(99,102,241,0.1)", color: "#a5b4fc", fontWeight: 600, border: "1px solid rgba(99,102,241,0.2)" }}>
                Download PNG
              </a>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ─── Create / edit link modal ───────────────────────────────────────── */
interface DomainOption { id: string; hostname: string; verified: boolean }

export function CreateLinkModal({ onClose, onSaved, editLink }: { onClose: () => void; onSaved: () => void; editLink?: LinkRow }) {
  const [url, setUrl]             = useState(editLink?.dest ?? "");
  const [slug, setSlug]           = useState(editLink ? editLink.short.split("/").pop() ?? "" : "");
  const [domainId, setDomainId]   = useState("");
  const [title, setTitle]         = useState("");
  const [tracking, setTracking]   = useState(true);
  const [activeTab, setActiveTab] = useState<"basic" | "routing" | "qr">("basic");
  const [rules, setRules] = useState<RuleDraft[]>([]);

  const isEdit = !!editLink;

  // On edit, load the link's existing routing rules to prefill the builder.
  const { data: detailData, loading: detailLoading, error: detailError } = useQuery<{ getLnkifyInfo: { target: string; lnkify: string; title: string | null; enableTracking: boolean; domainId: string | null; domain: { id: string; hostname: string } | null; rules: { type: string; value: string; target: string }[] | null } | null }>(
    GET_LNKIFY_DETAIL,
    { variables: { id: editLink?.id }, skip: !isEdit },
  );
  useHydrate(isEdit ? detailData : null, (d) => {
    const info = d.getLnkifyInfo;
    if (info) {
      setUrl(info.target ?? "");
      if (info.lnkify) setSlug(info.lnkify);
      if (info.title) setTitle(info.title);
      setTracking(info.enableTracking ?? true);
      if (info.domainId) setDomainId(info.domainId);
      else if (info.domain?.id) setDomainId(info.domain.id);
      const existing = info.rules ?? [];
      setRules(existing.map((r, i) => ({ id: i + 1, type: parseRuleType(r.type), value: r.value, target: r.target })));
    }
  });

  // Verified custom domains for the dropdown; the shared domain is
  // the default (empty domainId).
  const { data: domainData } = useQuery<{ domains: DomainOption[] }>(GET_DOMAINS);
  const domains = (domainData?.domains ?? []).filter((d) => d.verified);
  const selectedHost = domains.find((d) => d.id === domainId)?.hostname ?? PUBLIC_HOST;

  const [createLnkify, createState] = useMutation(CREATE_LNKIFY);
  const [updateLnkifies, updateState] = useMutation(UPDATE_LNKIFIES);
  const saving = createState.loading || updateState.loading;
  const saveError = createState.error || updateState.error;

  const canSave = url.startsWith("http") && !saving && !(isEdit && (detailLoading || !detailData || detailError));

  // Only well-formed rules are sent (value set + an http target).
  const ruleInputs = rules
    .filter((r) => r.value.trim() && r.target.startsWith("http"))
    .map((r) => ({ type: r.type, value: r.value.trim(), target: r.target.trim() }));

  const updateRule = (id: number, patch: Partial<RuleDraft>) =>
    setRules((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const handleSave = async () => {
    try {
      if (isEdit && editLink) {
        await updateLnkifies({ variables: { inputs: [{ id: editLink.id, target: url, title: title || undefined, enableTracking: tracking, rules: ruleInputs }] } });
      } else {
        await createLnkify({ variables: { target: url, lnkify: slug || undefined, enableTracking: tracking, domainId: domainId || undefined, rules: ruleInputs.length ? ruleInputs : undefined } });
      }
      onSaved();
    } catch {
      // Surfaced via saveError below.
    }
  };

  const defaultValueFor = (type: RuleType) => (type === "country" ? "US" : type === "device" ? "mobile" : "9-17");

  return (
    <Modal onClose={onClose} title={isEdit ? "Edit link" : "Create short link"} wide>
      <div className="p-6">
        {/* Tabs */}
        <div className="flex gap-1 mb-5 p-1 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", width: "fit-content" }}>
          {([["basic","Basic"],["routing","Smart routing"],["qr","QR code"]] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className="px-4 py-1.5 rounded-lg text-sm transition-all"
              style={{
                background: activeTab === id ? "rgba(99,102,241,0.15)" : "transparent",
                color: activeTab === id ? "#a5b4fc" : "#7880a0",
                fontWeight: activeTab === id ? 600 : 500,
                border: activeTab === id ? "1px solid rgba(99,102,241,0.25)" : "1px solid transparent",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {isEdit && detailLoading ? (
          <div className="py-10 text-center">
            <p className="text-sm" style={{ color: "#7880a0" }}>Loading link details…</p>
          </div>
        ) : isEdit && (detailError || !detailData) ? (
          <div className="py-10 text-center">
            <p className="text-sm" style={{ color: "#f87171" }}>Failed to load link details. Please try again.</p>
          </div>
        ) : (
          <>
            {activeTab === "basic" && (
              <div className="space-y-4">
                <Input
                  label="Title (optional)"
                  placeholder="My awesome link"
                  value={title}
                  onChange={setTitle}
                />
                <Input
                  label="Destination URL"
                  placeholder="https://your-long-url.com/page"
                  value={url}
                  onChange={setUrl}
                  error={url && !url.startsWith("http") ? "Must start with https://" : undefined}
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs mb-1.5" style={{ color: "#c4c9e2", fontWeight: 600 }}>Domain</label>
                    <select
                      value={domainId}
                      onChange={(e) => setDomainId(e.target.value)}
                      disabled={isEdit}
                      className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
                      style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)", color: "#e8eaf4", fontFamily: "Inter, sans-serif", opacity: isEdit ? 0.5 : 1 }}
                    >
                      <option value="">{PUBLIC_HOST}</option>
                      {domains.map((d) => <option key={d.id} value={d.id}>{d.hostname}</option>)}
                    </select>
                  </div>
                  <Input label="Custom back-half (optional)" placeholder="my-link" prefix={`${selectedHost}/`} value={slug} onChange={setSlug} mono />
                </div>
                <Toggle
                  checked={tracking}
                  onChange={setTracking}
                  label="Click tracking"
                  desc="Record geo, device, browser, and referrer for every click."
                />
              </div>
            )}

            {activeTab === "routing" && (
              <div>
                <p className="text-sm mb-4" style={{ color: "#7880a0" }}>
                  Add rules to redirect visitors based on country, device, or time of day. The first matching rule wins; everyone else gets the default destination below.
                </p>
                <div className="space-y-2 mb-4">
                  {rules.map((rule) => (
                    <div key={rule.id} className="flex items-center gap-2 p-3 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
                      <Grip size={12} style={{ color: "#3a4060" }} />
                      <select
                        value={rule.type}
                        onChange={(e) => { const type = parseRuleType(e.target.value); updateRule(rule.id, { type, value: defaultValueFor(type) }); }}
                        className="px-2 py-1.5 rounded-lg text-xs outline-none"
                        style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.2)", color: "#a5b4fc" }}
                      >
                        <option value="country">Country</option>
                        <option value="device">Device</option>
                        <option value="time">Time of day</option>
                      </select>
                      {rule.type === "device" ? (
                        <select
                          value={rule.value}
                          onChange={(e) => updateRule(rule.id, { value: e.target.value })}
                          className="px-2 py-1.5 rounded-lg text-xs outline-none"
                          style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2" }}
                        >
                          {["mobile","desktop","tablet"].map((d) => <option key={d} value={d}>{d}</option>)}
                        </select>
                      ) : (
                        <input
                          value={rule.value}
                          onChange={(e) => updateRule(rule.id, { value: rule.type === "country" ? e.target.value.toUpperCase().slice(0, 2) : e.target.value })}
                          placeholder={rule.type === "country" ? "US" : "9-17"}
                          className="w-16 px-2 py-1.5 rounded-lg text-xs bg-transparent outline-none"
                          style={{ border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2", fontFamily: "JetBrains Mono, monospace" }}
                        />
                      )}
                      <span className="text-xs" style={{ color: "#4a5270" }}>→</span>
                      <input
                        value={rule.target}
                        onChange={(e) => updateRule(rule.id, { target: e.target.value })}
                        placeholder="https://destination.com"
                        className="flex-1 px-2 py-1.5 rounded-lg text-xs bg-transparent outline-none"
                        style={{ border: `1px solid ${rule.target && !rule.target.startsWith("http") ? "rgba(239,68,68,0.4)" : "rgba(255,255,255,0.07)"}`, color: "#c4c9e2", fontFamily: "JetBrains Mono, monospace" }}
                      />
                      <button style={{ color: "#4a5270" }} onClick={() => setRules((r) => r.filter((x) => x.id !== rule.id))}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  {rules.length === 0 && <p className="text-xs" style={{ color: "#4a5270" }}>No rules — every visitor goes to the default destination.</p>}
                </div>
                <button
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs"
                  style={{ background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.2)", color: "#a5b4fc", fontWeight: 600 }}
                  onClick={() => setRules((r) => [...r, { id: Date.now(), type: "country", value: "US", target: "" }])}
                >
                  <PlusIcon size={11} /> Add rule
                </button>
                <p className="text-xs mt-2" style={{ color: "#4a5270" }}>Country uses a 2-letter code (e.g. <span style={{ fontFamily: "JetBrains Mono, monospace" }}>US</span>). Time uses a 24h window like <span style={{ fontFamily: "JetBrains Mono, monospace" }}>9-17</span> (wraps past midnight, e.g. <span style={{ fontFamily: "JetBrains Mono, monospace" }}>22-06</span>).</p>
                <div className="mt-4 p-3 rounded-xl" style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2 py-0.5 rounded" style={{ background: "rgba(255,255,255,0.04)", color: "#4a5270", fontWeight: 600 }}>Default</span>
                    <span className="text-xs" style={{ color: "#4a5270" }}>→</span>
                    <span className="text-xs truncate" style={{ color: "#7880a0", fontFamily: "JetBrains Mono, monospace" }}>{url || "your destination URL"}</span>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "qr" && (
              isEdit && editLink ? (
                <QRPanel id={editLink.id} slug={editLink.short.split("/").pop() ?? ""} host={editLink.domain} />
              ) : (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <QrCode size={32} style={{ color: "#4a5270" }} />
                  <p className="text-sm" style={{ color: "#7880a0", maxWidth: 320, lineHeight: 1.6 }}>
                    QR codes are generated from the saved link. Create this link first — then reopen it (or use the QR action in the list) to download the SVG or PNG.
                  </p>
                </div>
              )
            )}

            {saveError && <p className="text-sm mt-4" style={{ color: "#f87171" }}>{saveError.message}</p>}

            <div className="flex justify-end gap-2 mt-6 pt-4" style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
              <button onClick={onClose} className="px-4 py-2 rounded-xl text-sm" style={{ color: "#7880a0", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", fontWeight: 600 }}>
                Cancel
              </button>
              <button onClick={handleSave} disabled={!canSave} className="px-5 py-2 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, opacity: canSave ? 1 : 0.5 }}>
                {saving ? "Saving…" : isEdit ? "Save changes" : "Create link"}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/* ─── Link detail / analytics screen ────────────────────────────────── */
interface DetailHit { id: string; createdAt: string | null; browser: { name: string | null } | null; os: { name: string | null } | null }
interface LinkDetailData {
  getLnkifyInfo: {
    id: string; lnkify: string; target: string; hitCount: number; createdAt: string;
    byCountryGraph: { country: { name: string | null; code: string | null } | null; count: number }[] | null;
    byChannel: { channel: string | null; count: number }[] | null;
    hits: DetailHit[] | null;
  } | null;
}

// Aggregate an array into [{ label, count }] sorted desc, top N.
function tally<T>(items: T[], key: (t: T) => string, topN = 6): { label: string; count: number }[] {
  const map = new Map<string, number>();
  for (const it of items) {
    const k = key(it) || "Unknown";
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return [...map.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, topN);
}

function BreakdownBar({ rows, total, accent }: { rows: { label: string; count: number }[]; total: number; accent: string }) {
  if (rows.length === 0) return <p className="text-xs" style={{ color: "#4a5270" }}>No data yet.</p>;
  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const pct = total ? Math.round((r.count / total) * 100) : 0;
        return (
          <div key={r.label}>
            <div className="flex justify-between mb-1.5">
              <span className="text-xs truncate mr-2" style={{ color: "#c4c9e2" }}>{r.label}</span>
              <span className="text-xs shrink-0" style={{ color: "#6366f1", fontWeight: 700 }}>{pct}%</span>
            </div>
            <div className="h-1 rounded-full" style={{ background: "rgba(255,255,255,0.05)" }}>
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: accent }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LinkDetail({ link, plan, onBack, onEdit }: { link: LinkRow; plan: string; onBack: () => void; onEdit: () => void }) {
  const [copied, setCopied] = useState(false);
  const isHistoryLimited = plan === "free";

  const { data, loading, error } = useQuery<LinkDetailData>(GET_LNKIFY_DETAIL, { variables: { id: link.id } });
  const info = data?.getLnkifyInfo;

  const handleCopy = () => {
    navigator.clipboard.writeText(`https://${link.short}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const hits = info?.hits ?? [];

  // Clicks over time — bucket real hits by day (last ~30 days present).
  const byDay = new Map<string, number>();
  for (const h of hits) {
    if (!h.createdAt) continue;
    const d = new Date(/^\d+$/.test(h.createdAt) ? Number(h.createdAt) : h.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const key = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    byDay.set(key, (byDay.get(key) ?? 0) + 1);
  }
  const clicksSeries = [...byDay.entries()].map(([day, clicks]) => ({ day, clicks })).slice(-30);

  const countries = (info?.byCountryGraph ?? [])
    .map((c) => ({ label: c.country?.name || c.country?.code || "Unknown", count: c.count }))
    .sort((a, b) => b.count - a.count).slice(0, 6);
  const countryTotal = countries.reduce((a, c) => a + c.count, 0);

  const channels = (info?.byChannel ?? [])
    .map((c) => ({ label: c.channel || "direct", count: c.count }))
    .sort((a, b) => b.count - a.count).slice(0, 6);
  const channelTotal = channels.reduce((a, c) => a + c.count, 0);

  const browsers = tally(hits, (h) => h.browser?.name || "Unknown");
  const browserTotal = browsers.reduce((a, b) => a + b.count, 0);

  return (
    <div className="p-6 space-y-6">
      {/* Back + header */}
      <button className="flex items-center gap-1.5 text-sm mb-2" style={{ color: "#7880a0", fontWeight: 500 }} onClick={onBack}>
        <ArrowLeft size={14} /> Back to links
      </button>

      <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <p className="text-lg truncate" style={{ color: "#f0f2f8", fontWeight: 700, fontFamily: "JetBrains Mono, monospace", fontSize: "1rem" }}>
                https://{link.short}
              </p>
            </div>
            <p className="text-sm truncate" style={{ color: "#4a5270" }}>{link.dest}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={handleCopy} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: copied ? "#34d399" : "#c4c9e2", fontWeight: 600 }}>
              {copied ? <Check size={12} /> : <Copy size={12} />}
              {copied ? "Copied!" : "Copy"}
            </button>
            <button onClick={onEdit} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2", fontWeight: 600 }}>
              <Edit2 size={12} /> Edit
            </button>
          </div>
        </div>
        {isHistoryLimited && (
          <div className="mt-3 px-3 py-2 rounded-lg flex items-center gap-2" style={{ background: "rgba(251,191,36,0.06)", border: "1px solid rgba(251,191,36,0.15)" }}>
            <Clock size={12} style={{ color: "#fbbf24" }} />
            <p className="text-xs" style={{ color: "#d97706" }}>Analytics retained for 90 days on the Free plan. <span style={{ color: "#6366f1", fontWeight: 600 }}>Upgrade for longer history →</span></p>
          </div>
        )}
      </div>

      {loading && <p className="text-sm" style={{ color: "#7880a0" }}>Loading analytics…</p>}
      {error && <p className="text-sm" style={{ color: "#f87171" }}>{error.message}</p>}

      {!loading && !error && (
        <>
          {/* Stat cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <StatCard label="Total clicks"  value={(info?.hitCount ?? link.clicks).toLocaleString()} />
            <StatCard label="Countries"     value={String((info?.byCountryGraph ?? []).length)} />
            <StatCard label="Channels"      value={String((info?.byChannel ?? []).length)} />
            <StatCard label="Browsers"      value={String(browsers.length)} />
          </div>

          {/* Clicks chart (real, from hit timestamps) */}
          <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
            <p className="text-xs mb-4" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Clicks over time</p>
            {clicksSeries.length === 0 ? (
              <p className="text-sm" style={{ color: "#4a5270" }}>No clicks recorded yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height={160}>
                <AreaChart data={clicksSeries} margin={{ top: 4, right: 0, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="detailGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#22d3ee" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="day" tick={{ fill: "#4a5270", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: "#4a5270", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 10, fontSize: 12 }} labelStyle={{ color: "#7880a0" }} itemStyle={{ color: "#e8eaf4" }} />
                  <Area type="monotone" dataKey="clicks" stroke="#6366f1" strokeWidth={2} fill="url(#detailGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Countries + browsers + channels (all real) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
              <div className="flex items-center gap-2 mb-4"><MapIcon size={13} style={{ color: "#6366f1" }} /><p className="text-xs" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Top countries</p></div>
              <BreakdownBar rows={countries} total={countryTotal} accent="linear-gradient(90deg, #6366f1, #22d3ee)" />
            </div>

            <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
              <div className="flex items-center gap-2 mb-4"><Monitor size={13} style={{ color: "#6366f1" }} /><p className="text-xs" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Browsers</p></div>
              <BreakdownBar rows={browsers} total={browserTotal} accent="#6366f1" />
            </div>

            <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
              <div className="flex items-center gap-2 mb-4"><Globe size={13} style={{ color: "#6366f1" }} /><p className="text-xs" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Channels</p></div>
              <BreakdownBar rows={channels} total={channelTotal} accent="#a78bfa" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ─── Links screen (main list) ───────────────────────────────────────── */
export function LinksScreen({ ctx }: { ctx: DashboardCtx }) {
  const { showCreateModal, setShowCreateModal } = ctx;

  const [selectedLink, setSelectedLink] = useState<LinkRow | null>(null);
  const [editLink, setEditLink] = useState<LinkRow | undefined>(undefined);
  const [qrLink, setQrLink] = useState<LinkRow | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const perPage = 5;

  // Debounce the search box: the query (findMany + count) only fires ~300ms after
  // the user stops typing, instead of once per keystroke, and resetting to page 1
  // is tied to the debounced value so it doesn't fight an in-flight page change.
  useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Server-side pagination + search: only the current page of rows is fetched,
  // so a Pro account with thousands of links never loads them all into memory.
  const { data, loading, error, refetch } = useQuery<{
    lnkifyConnection: { totalCount: number; items: LnkifyNode[] };
  }>(GET_LNKIFY_CONNECTION, {
    variables: { skip: (page - 1) * perPage, take: perPage, search: debouncedSearch || null },
    fetchPolicy: "cache-and-network",
  });

  const totalCount = data?.lnkifyConnection.totalCount ?? 0;
  const paginated: LinkRow[] = (data?.lnkifyConnection.items ?? []).map(toRow);
  const totalPages = Math.max(1, Math.ceil(totalCount / perPage));

  // Windowed page buttons (current ±2) so a large account doesn't render
  // hundreds of pager buttons.
  const pageWindow: number[] = [];
  for (let i = Math.max(1, page - 2); i <= Math.min(totalPages, page + 2); i++) pageWindow.push(i);

  const [deleteLnkifies] = useMutation(DELETE_LNKIFIES);

  const onSaved = () => { setShowCreateModal(false); setEditLink(undefined); refetch(); ctx.refetchUsage(); };
  const handleDelete = async (id: string) => {
    if (!confirm("Delete this link? This cannot be undone.")) return;
    try {
      await deleteLnkifies({ variables: { ids: [id] } });
      refetch();
      ctx.refetchUsage();
    } catch {
      // no-op; list stays as-is on failure
    }
  };

  const handleCopy = (id: string, val: string) => {
    navigator.clipboard.writeText(`https://${val}`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  if (selectedLink) {
    return (
      <>
        <LinkDetail link={selectedLink} plan={ctx.plan} onBack={() => setSelectedLink(null)} onEdit={() => { setEditLink(selectedLink); setShowCreateModal(true); }} />
        {(showCreateModal || editLink) && (
          <CreateLinkModal onClose={() => { setShowCreateModal(false); setEditLink(undefined); }} onSaved={onSaved} editLink={editLink} />
        )}
      </>
    );
  }

  return (
    <div className="p-6">
      <ScreenHeader
        title="Links"
        desc={`${totalCount.toLocaleString()} ${totalCount === 1 ? "link" : "links"}`}
        action={
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm text-white"
            style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, boxShadow: "0 0 16px rgba(99,102,241,0.25)" }}
          >
            <Plus size={14} /> Create link
          </button>
        }
      />

      {/* Search + filter bar */}
      <div className="flex items-center gap-2 mb-4">
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl flex-1" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", maxWidth: 360 }}>
          <Search size={13} style={{ color: "#4a5270" }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search links or destinations…"
            className="bg-transparent text-sm outline-none flex-1"
            style={{ color: "#c4c9e2", fontFamily: "Inter, sans-serif", fontSize: "0.82rem" }}
          />
        </div>
        <button className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", color: "#7880a0", fontWeight: 600 }}>
          <Filter size={12} /> Filter
        </button>
      </div>

      {/* Table */}
      {loading ? (
        <p className="text-sm px-1 py-6" style={{ color: "#7880a0" }}>Loading links…</p>
      ) : error ? (
        <p className="text-sm px-1 py-6" style={{ color: "#f87171" }}>{error.message}</p>
      ) : paginated.length === 0 ? (
        <EmptyState icon={<Link2 size={20} />} title="No links yet" desc="Create your first short link to start tracking clicks." cta="Create link" onCta={() => setShowCreateModal(true)} />
      ) : (
        <div className="rounded-2xl overflow-hidden" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
          {/* Header */}
          <div className="grid grid-cols-12 gap-2 px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            {["Short link", "Destination", "Clicks", "Created", ""].map((h, i) => (
              <p key={i} className={`text-xs ${i === 0 ? "col-span-3" : i === 1 ? "col-span-4" : i === 2 ? "col-span-2" : i === 3 ? "col-span-2" : "col-span-1"}`} style={{ color: "#4a5270", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>{h}</p>
            ))}
          </div>
          {paginated.map((link, i) => (
            <div
              key={link.id}
              className="grid grid-cols-12 gap-2 items-center px-4 py-3.5 group transition-colors cursor-pointer"
              style={{ borderBottom: i < paginated.length - 1 ? "1px solid rgba(255,255,255,0.04)" : undefined }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.02)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
              onClick={() => setSelectedLink(link)}
            >
              {/* Short link */}
              <div className="col-span-3 flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style={{ background: "rgba(99,102,241,0.1)", border: "1px solid rgba(99,102,241,0.15)" }}>
                  <Link2 size={12} style={{ color: "#6366f1" }} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs truncate" style={{ color: "#e8eaf4", fontWeight: 600, fontFamily: "JetBrains Mono, monospace" }}>{link.short}</p>
                  {link.badge && <span className="text-xs" style={{ color: "#fbbf24" }}>{link.badge}</span>}
                </div>
              </div>
              {/* Dest */}
              <p className="col-span-4 text-xs truncate" style={{ color: "#4a5270" }}>{link.dest}</p>
              {/* Clicks */}
              <p className="col-span-2 text-sm" style={{ color: "#e8eaf4", fontWeight: 700 }}>{link.clicks.toLocaleString()}</p>
              {/* Created */}
              <p className="col-span-2 text-xs" style={{ color: "#4a5270" }}>{link.created}</p>
              {/* Actions */}
              <div className="col-span-1 flex items-center gap-0.5 justify-end opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                <button className="p-1.5 rounded-lg" style={{ color: copiedId === link.id ? "#34d399" : "#4a5270" }} onClick={() => handleCopy(link.id, link.short)} title="Copy">
                  <Copy size={12} />
                </button>
                <button className="p-1.5 rounded-lg" style={{ color: "#4a5270" }} title="Edit" onClick={() => { setEditLink(link); setShowCreateModal(true); }}>
                  <Edit2 size={12} />
                </button>
                <button className="p-1.5 rounded-lg" style={{ color: "#4a5270" }} title="QR" onClick={() => setQrLink(link)}><QrCode size={12} /></button>
                <button className="p-1.5 rounded-lg" style={{ color: "#4a5270" }} title="Delete" onClick={() => handleDelete(link.id)}><Trash2 size={12} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <p className="text-xs" style={{ color: "#4a5270" }}>Showing {(page-1)*perPage+1}–{Math.min(page*perPage, totalCount)} of {totalCount.toLocaleString()}</p>
          <div className="flex gap-1">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="p-2 rounded-lg" style={{ color: page === 1 ? "#3a4060" : "#7880a0", background: "rgba(255,255,255,0.04)" }}>
              <ChevronLeft size={14} />
            </button>
            {pageWindow.map((p) => (
              <button key={p} onClick={() => setPage(p)} className="w-8 h-8 rounded-lg text-xs" style={{ background: page === p ? "rgba(99,102,241,0.15)" : "rgba(255,255,255,0.04)", color: page === p ? "#a5b4fc" : "#7880a0", fontWeight: page === p ? 700 : 500 }}>
                {p}
              </button>
            ))}
            <button disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} className="p-2 rounded-lg" style={{ color: page === totalPages ? "#3a4060" : "#7880a0", background: "rgba(255,255,255,0.04)" }}>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      {(showCreateModal || editLink) && (
        <CreateLinkModal onClose={() => { setShowCreateModal(false); setEditLink(undefined); }} onSaved={onSaved} editLink={editLink} />
      )}
      {qrLink && <QrModal link={qrLink} onClose={() => setQrLink(null)} />}
    </div>
  );
}

/* ─── Real QR code modal (server-rendered QR for a link) ─────────────── */
function QrModal({ link, onClose }: { link: LinkRow; onClose: () => void }) {
  return (
    <Modal onClose={onClose} title="QR code">
      <div className="p-6">
        <QRPanel id={link.id} slug={link.short.split("/").pop() ?? ""} host={link.domain} />
      </div>
    </Modal>
  );
}
