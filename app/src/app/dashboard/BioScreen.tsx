import { useState } from "react";
import { useQuery, useMutation } from "@apollo/client";
import { Plus, Trash2, Edit2, ExternalLink } from "lucide-react";
import { ScreenHeader, Input, Modal, EmptyState } from "./shared";
import { PLAN_LIMITS } from "./types";
import type { DashboardCtx } from "./types";
import {
  GET_BIO_PAGES, CREATE_BIO_PAGE, ADD_BIO_LINK, DELETE_BIO_LINK,
  UPDATE_BIO_PAGE, DELETE_BIO_PAGE,
} from "../../graphql/operations";
import { BIO_BASE } from "../../lib/config";

const THEMES = [
  { id: "dark",    label: "Dark",    bg: "#070c1b", accent: "#6366f1" },
  { id: "light",   label: "Light",   bg: "#f8f9fb", accent: "#6366f1" },
  { id: "gradient",label: "Gradient",bg: "linear-gradient(135deg,#1e1b4b,#0f172a)", accent: "#22d3ee" },
  { id: "ocean",   label: "Ocean",   bg: "linear-gradient(135deg,#0c4a6e,#0f172a)", accent: "#38bdf8" },
];

interface BioLink { id: string; label: string | null; url: string; order: number }
interface BioPage { id: string; slug: string; theme: string | null; title: string | null; createdAt: string; links: BioLink[] }

function initials(s: string): string {
  return (s.trim().slice(0, 2) || "?").toUpperCase();
}

/* ─── New bio page modal ────────────────────────────────────────────── */
function NewPageModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [theme, setTheme] = useState("dark");
  const [createBioPage, { loading, error }] = useMutation(CREATE_BIO_PAGE);

  const handleCreate = async () => {
    try {
      await createBioPage({ variables: { input: { slug, title: title || undefined, theme } } });
      onCreated();
      onClose();
    } catch { /* shown via error */ }
  };
  const canSave = slug.trim().length > 0 && !loading;

  return (
    <Modal onClose={onClose} title="New bio page">
      <div className="p-6 space-y-4">
        <Input label="Page slug" prefix={`${BIO_BASE}/`} value={slug} onChange={setSlug} mono />
        <Input label="Title (optional)" placeholder="Your name or brand" value={title} onChange={setTitle} />
        <div>
          <label className="block text-xs mb-2" style={{ color: "#c4c9e2", fontWeight: 600 }}>Theme</label>
          <div className="grid grid-cols-4 gap-2">
            {THEMES.map((t) => (
              <button key={t.id} onClick={() => setTheme(t.id)} className="rounded-xl overflow-hidden" style={{ border: `2px solid ${theme === t.id ? "#6366f1" : "rgba(255,255,255,0.07)"}` }}>
                <div className="h-8" style={{ background: t.bg }} />
                <p className="text-xs py-1 text-center" style={{ background: "#0a1020", color: theme === t.id ? "#a5b4fc" : "#4a5270", fontWeight: theme === t.id ? 700 : 500 }}>{t.label}</p>
              </button>
            ))}
          </div>
        </div>
        {error && <p className="text-xs" style={{ color: "#f87171" }}>{error.message}</p>}
        <div className="flex gap-2 pt-2">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl text-sm" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2", fontWeight: 600 }}>Cancel</button>
          <button disabled={!canSave} onClick={handleCreate} className="flex-1 py-2.5 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, opacity: canSave ? 1 : 0.5 }}>
            {loading ? "Creating…" : "Create page"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ─── Bio editor ────────────────────────────────────────────────────── */
function BioEditor({ page, onClose, onChanged }: { page: BioPage; onClose: () => void; onChanged: () => void }) {
  const [theme, setTheme] = useState(page.theme ?? "dark");
  const [newLabel, setNewLabel] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const currentTheme = THEMES.find((t) => t.id === theme) ?? THEMES[0];

  const [addBioLink, addState] = useMutation(ADD_BIO_LINK);
  const [deleteBioLink] = useMutation(DELETE_BIO_LINK);
  const [updateBioPage, themeState] = useMutation(UPDATE_BIO_PAGE);

  const links = [...page.links].sort((a, b) => a.order - b.order);

  const handleAdd = async () => {
    if (!newUrl.startsWith("http")) return;
    try {
      await addBioLink({ variables: { bioPageId: page.id, input: { label: newLabel || undefined, url: newUrl, order: links.length } } });
      setNewLabel(""); setNewUrl(""); onChanged();
    } catch { /* shown via addState.error */ }
  };
  const handleRemove = async (id: string) => {
    try { await deleteBioLink({ variables: { id } }); onChanged(); } catch { /* no-op */ }
  };
  const handleSaveTheme = async (t: string) => {
    setTheme(t);
    try { await updateBioPage({ variables: { id: page.id, input: { theme: t } } }); onChanged(); } catch { /* no-op */ }
  };

  return (
    <Modal onClose={onClose} title={`Edit bio page — ${page.title || page.slug}`} wide>
      <div className="p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Editor */}
        <div className="space-y-5">
          <Input label="Public URL" prefix={`${BIO_BASE}/`} value={page.slug} mono />

          {/* Theme picker */}
          <div>
            <label className="block text-xs mb-2" style={{ color: "#c4c9e2", fontWeight: 600 }}>Theme {themeState.loading && <span style={{ color: "#4a5270" }}>· saving…</span>}</label>
            <div className="grid grid-cols-4 gap-2">
              {THEMES.map((t) => (
                <button key={t.id} onClick={() => handleSaveTheme(t.id)} className="rounded-xl overflow-hidden" style={{ border: `2px solid ${theme === t.id ? "#6366f1" : "rgba(255,255,255,0.07)"}` }}>
                  <div className="h-8" style={{ background: t.bg }} />
                  <p className="text-xs py-1 text-center" style={{ background: "#0a1020", color: theme === t.id ? "#a5b4fc" : "#4a5270", fontWeight: theme === t.id ? 700 : 500 }}>{t.label}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Links */}
          <div>
            <label className="block text-xs mb-2" style={{ color: "#c4c9e2", fontWeight: 600 }}>Bio links</label>
            <div className="space-y-1.5 mb-2">
              {links.map((link) => (
                <div key={link.id} className="flex items-center gap-2 p-2.5 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs truncate" style={{ color: "#e8eaf4", fontWeight: 600 }}>{link.label || link.url}</p>
                    <p className="text-xs truncate" style={{ color: "#4a5270", fontFamily: "JetBrains Mono, monospace" }}>{link.url}</p>
                  </div>
                  <button onClick={() => handleRemove(link.id)} style={{ color: "#4a5270" }}><Trash2 size={12} /></button>
                </div>
              ))}
              {links.length === 0 && <p className="text-xs" style={{ color: "#4a5270" }}>No links yet — add one below.</p>}
            </div>
            {/* Add link */}
            <div className="flex items-center gap-2 p-2.5 rounded-xl" style={{ background: "rgba(255,255,255,0.03)", border: "1px dashed rgba(255,255,255,0.1)" }}>
              <div className="flex-1 min-w-0 grid grid-cols-2 gap-2">
                <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="Label" className="bg-transparent text-xs outline-none" style={{ color: "#e8eaf4", fontWeight: 600 }} />
                <input value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="https://…" className="bg-transparent text-xs outline-none truncate" style={{ color: "#4a5270", fontFamily: "JetBrains Mono, monospace" }} />
              </div>
              <button onClick={handleAdd} disabled={!newUrl.startsWith("http") || addState.loading} style={{ color: newUrl.startsWith("http") ? "#a5b4fc" : "#3a4060" }}><Plus size={14} /></button>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button onClick={onClose} className="py-2.5 px-5 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}>Done</button>
          </div>
        </div>

        {/* Live phone preview */}
        <div className="flex justify-center">
          <div className="w-52 rounded-3xl overflow-hidden flex flex-col" style={{ height: 400, background: currentTheme.bg, border: "4px solid rgba(255,255,255,0.1)", boxShadow: "0 0 40px rgba(0,0,0,0.5)" }}>
            <div className="h-5 flex items-center justify-center shrink-0" style={{ background: "rgba(0,0,0,0.3)" }}>
              <div className="w-16 h-2 rounded-full" style={{ background: "rgba(0,0,0,0.4)" }} />
            </div>
            <div className="flex-1 p-4 flex flex-col items-center overflow-hidden">
              <div className="w-10 h-10 rounded-full flex items-center justify-center mb-2 text-white" style={{ background: currentTheme.accent, fontWeight: 700, fontSize: "0.9rem" }}>{initials(page.title || page.slug)}</div>
              <p className="text-xs mb-0.5 text-center" style={{ color: theme === "light" ? "#0d1528" : "#f0f2f8", fontWeight: 700 }}>{page.title || page.slug}</p>
              <p className="text-xs mb-3" style={{ color: theme === "light" ? "#7880a0" : "#4a5270" }}>/{page.slug}</p>
              <div className="w-full space-y-1.5">
                {links.slice(0, 4).map((l) => (
                  <div key={l.id} className="w-full py-2 rounded-xl text-center" style={{ background: theme === "light" ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.08)", borderRadius: 12 }}>
                    <p className="text-xs" style={{ color: theme === "light" ? "#0d1528" : "#e8eaf4", fontWeight: 600 }}>{l.label || l.url}</p>
                  </div>
                ))}
                {links.length > 4 && <p className="text-center text-xs" style={{ color: theme === "light" ? "#9ba3b8" : "#4a5270" }}>+{links.length - 4} more</p>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function BioScreen({ ctx }: { ctx: DashboardCtx }) {
  const { plan, setScreen } = ctx;
  const limits = PLAN_LIMITS[plan];
  const [editPage, setEditPage] = useState<BioPage | null>(null);
  const [showNew, setShowNew] = useState(false);

  const { data, loading, error, refetch } = useQuery<{ bioPages: BioPage[] }>(GET_BIO_PAGES);
  const pages = data?.bioPages ?? [];
  const [deleteBioPage] = useMutation(DELETE_BIO_PAGE);

  const used = pages.length;
  const maxPages = limits.bioPages;

  // Keep the open editor in sync with refetched data.
  const liveEditPage = editPage ? pages.find((p) => p.id === editPage.id) ?? editPage : null;

  const handleDeletePage = async (id: string) => {
    if (!confirm("Delete this bio page?")) return;
    try { await deleteBioPage({ variables: { id } }); refetch(); ctx.refetchUsage(); } catch { /* no-op */ }
  };

  return (
    <div className="p-6">
      <ScreenHeader
        title="Link-in-bio"
        desc={`${used} of ${maxPages} bio page${maxPages === 1 ? "" : "s"} used`}
        action={
          <button
            onClick={() => setShowNew(true)}
            disabled={used >= maxPages}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm text-white"
            style={{ background: used >= maxPages ? "rgba(255,255,255,0.06)" : "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, opacity: used >= maxPages ? 0.5 : 1 }}
          >
            <Plus size={14} /> New bio page
          </button>
        }
      />

      {used >= maxPages && maxPages > 0 && (
        <div className="mb-4 p-3 rounded-xl flex items-center justify-between gap-3" style={{ background: "rgba(251,191,36,0.06)", border: "1px solid rgba(251,191,36,0.15)" }}>
          <p className="text-xs" style={{ color: "#d97706" }}>You've used all {maxPages} bio page{maxPages === 1 ? "" : "s"} on your {plan} plan.</p>
          <button onClick={() => setScreen("plans")} className="text-xs px-3 py-1.5 rounded-lg shrink-0" style={{ background: "rgba(99,102,241,0.1)", color: "#a5b4fc", fontWeight: 600, border: "1px solid rgba(99,102,241,0.2)" }}>Upgrade</button>
        </div>
      )}

      {loading ? (
        <p className="text-sm px-1 py-6" style={{ color: "#7880a0" }}>Loading bio pages…</p>
      ) : error ? (
        <p className="text-sm px-1 py-6" style={{ color: "#f87171" }}>{error.message}</p>
      ) : pages.length === 0 ? (
        <EmptyState icon={<ExternalLink size={20} />} title="No bio pages yet" desc="Create a link-in-bio page to share all your links from one place." cta="New bio page" onCta={() => setShowNew(true)} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {pages.map((page) => {
            const t = THEMES.find((x) => x.id === (page.theme ?? "dark")) ?? THEMES[0];
            return (
              <div key={page.id} className="rounded-2xl overflow-hidden" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
                <div className="h-24 flex items-center justify-center" style={{ background: t.bg }}>
                  <div className="text-center">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center mx-auto mb-1 text-white text-xs" style={{ background: t.accent, fontWeight: 700 }}>
                      {initials(page.title || page.slug)}
                    </div>
                    <p className="text-xs" style={{ color: page.theme === "light" ? "#0d1528" : "#e8eaf4", fontWeight: 600 }}>{page.title || page.slug}</p>
                  </div>
                </div>
                <div className="p-4">
                  <p className="text-xs mb-3 truncate" style={{ color: "#7880a0", fontFamily: "JetBrains Mono, monospace" }}>{BIO_BASE}/{page.slug}</p>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="text-center">
                      <p className="text-sm" style={{ color: "#e8eaf4", fontWeight: 700 }}>{page.links.length}</p>
                      <p className="text-xs" style={{ color: "#4a5270" }}>links</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setEditPage(page)} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs" style={{ background: "rgba(99,102,241,0.1)", color: "#a5b4fc", fontWeight: 600, border: "1px solid rgba(99,102,241,0.2)" }}>
                      <Edit2 size={11} /> Edit
                    </button>
                    <a href={`${BIO_BASE}/${page.slug}`} target="_blank" rel="noreferrer" className="p-2 rounded-xl" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", color: "#7880a0" }}>
                      <ExternalLink size={13} />
                    </a>
                    <button onClick={() => handleDeletePage(page.id)} className="p-2 rounded-xl" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)", color: "#7880a0" }}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {liveEditPage && <BioEditor page={liveEditPage} onClose={() => setEditPage(null)} onChanged={() => { refetch(); ctx.refetchUsage(); }} />}
      {showNew && <NewPageModal onClose={() => setShowNew(false)} onCreated={() => { refetch(); ctx.refetchUsage(); }} />}
    </div>
  );
}
