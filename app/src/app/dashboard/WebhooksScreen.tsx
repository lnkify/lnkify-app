import { useState } from "react";
import { useQuery, useMutation } from "@apollo/client";
import { Plus, Check, X, Trash2, Webhook } from "lucide-react";
import { LockedOverlay, ScreenHeader, Modal, Input, Toggle, EmptyState } from "./shared";
import type { DashboardCtx } from "./types";
import {
  GET_WEBHOOKS, GET_WEBHOOK_DELIVERIES, CREATE_WEBHOOK, UPDATE_WEBHOOK, DELETE_WEBHOOK,
} from "../../graphql/operations";

// TODO: This event list is hardcoded on the frontend and should eventually be
// fetched from the server so the UI stays in sync with the backend.
// The events the server actually fires.
const EVENTS = ["link.created", "link.clicked", "bio.viewed"];

interface WebhookRow { id: string; url: string; events: string[]; enabled: boolean; createdAt: string }
interface Delivery { id: string; event: string; status: number; response: string | null; attemptedAt: string }

function fmtTs(raw: string): string {
  const d = new Date(/^\d+$/.test(raw) ? Number(raw) : raw);
  return Number.isNaN(d.getTime()) ? raw : d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function AddEndpointModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["link.clicked"]);
  const [createWebhook, { loading, error }] = useMutation(CREATE_WEBHOOK);

  const toggle = (ev: string) =>
    setEvents((e) => e.includes(ev) ? e.filter((x) => x !== ev) : [...e, ev]);

  const handleCreate = async () => {
    try {
      await createWebhook({ variables: { input: { url, events } } });
      onCreated();
      onClose();
    } catch { /* shown via error */ }
  };

  const canSave = url.startsWith("http") && events.length > 0 && !loading;

  return (
    <Modal onClose={onClose} title="Add webhook endpoint">
      <div className="p-6 space-y-4">
        <Input label="Endpoint URL" placeholder="https://your.app/webhooks/lnkify" value={url} onChange={setUrl} mono />

        <div>
          <label className="block text-xs mb-2" style={{ color: "#c4c9e2", fontWeight: 600 }}>Events to subscribe</label>
          <div className="space-y-2">
            {EVENTS.map((ev) => (
              <button
                key={ev}
                onClick={() => toggle(ev)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left"
                style={{ background: events.includes(ev) ? "rgba(99,102,241,0.08)" : "rgba(255,255,255,0.03)", border: `1px solid ${events.includes(ev) ? "rgba(99,102,241,0.3)" : "rgba(255,255,255,0.07)"}` }}
              >
                <div className="w-4 h-4 rounded flex items-center justify-center" style={{ background: events.includes(ev) ? "#6366f1" : "rgba(255,255,255,0.05)", border: events.includes(ev) ? "none" : "1px solid rgba(255,255,255,0.1)" }}>
                  {events.includes(ev) && <Check size={9} className="text-white" />}
                </div>
                <span className="text-sm" style={{ color: "#c4c9e2", fontFamily: "JetBrains Mono, monospace" }}>{ev}</span>
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-xs" style={{ color: "#f87171" }}>{error.message}</p>}

        <div className="flex gap-2 pt-2">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl text-sm" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "#c4c9e2", fontWeight: 600 }}>Cancel</button>
          <button disabled={!canSave} onClick={handleCreate} className="flex-1 py-2.5 rounded-xl text-sm text-white" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, opacity: canSave ? 1 : 0.5 }}>
            {loading ? "Adding…" : "Add endpoint"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function DeliveriesLog({ webhookId }: { webhookId: string }) {
  const { data, loading } = useQuery<{ webhookDeliveries: Delivery[] }>(GET_WEBHOOK_DELIVERIES, { variables: { webhookId } });
  const deliveries = data?.webhookDeliveries ?? [];

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
      <div className="px-5 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <p className="text-xs" style={{ color: "#7880a0", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>Recent deliveries</p>
      </div>
      {loading ? (
        <p className="text-sm px-5 py-4" style={{ color: "#7880a0" }}>Loading…</p>
      ) : deliveries.length === 0 ? (
        <p className="text-sm px-5 py-4" style={{ color: "#4a5270" }}>No deliveries yet.</p>
      ) : deliveries.map((d, i) => {
        const ok = d.status >= 200 && d.status < 300;
        return (
          <div key={d.id} className="flex items-center gap-4 px-5 py-3" style={{ borderBottom: i < deliveries.length - 1 ? "1px solid rgba(255,255,255,0.04)" : undefined }}>
            <div className="w-5 h-5 rounded-full flex items-center justify-center shrink-0" style={{ background: ok ? "rgba(52,211,153,0.12)" : "rgba(239,68,68,0.12)" }}>
              {ok ? <Check size={10} style={{ color: "#34d399" }} /> : <X size={10} style={{ color: "#f87171" }} />}
            </div>
            <span className="text-xs flex-1" style={{ color: "#c4c9e2", fontFamily: "JetBrains Mono, monospace" }}>{d.event}</span>
            <span className="text-xs" style={{ color: ok ? "#34d399" : "#f87171", fontWeight: 700 }}>{d.status}</span>
            <span className="text-xs" style={{ color: "#4a5270" }}>{fmtTs(d.attemptedAt)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function WebhooksScreen({ ctx }: { ctx: DashboardCtx }) {
  const { plan, setScreen } = ctx;
  const isLocked = plan !== "pro";
  const [showAdd, setShowAdd] = useState(false);

  const { data, loading, error, refetch } = useQuery<{ webhooks: WebhookRow[] }>(GET_WEBHOOKS, { skip: isLocked });
  const endpoints = data?.webhooks ?? [];
  const [updateWebhook] = useMutation(UPDATE_WEBHOOK);
  const [deleteWebhook] = useMutation(DELETE_WEBHOOK);

  const handleToggle = async (id: string, enabled: boolean) => {
    try { await updateWebhook({ variables: { id, input: { enabled } } }); refetch(); ctx.refetchUsage(); } catch { /* no-op */ }
  };
  const handleDelete = async (id: string) => {
    if (!confirm("Delete this webhook endpoint?")) return;
    try { await deleteWebhook({ variables: { id } }); refetch(); ctx.refetchUsage(); } catch { /* no-op */ }
  };

  return (
    <div className="p-6 relative">
      {isLocked && (
        <div className="absolute inset-4 z-20">
          <LockedOverlay
            requiredPlan="pro"
            reason="Webhooks fire real-time events to your endpoints on link clicks, creations, and bio views. Available on Pro plan."
            onUpgrade={() => setScreen("plans")}
          />
        </div>
      )}

      <ScreenHeader
        title="Webhooks"
        desc="Fire events to your endpoints in real time."
        action={
          <button
            onClick={() => setShowAdd(true)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm text-white"
            style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700 }}
          >
            <Plus size={14} /> Add endpoint
          </button>
        }
      />

      {isLocked ? null : loading ? (
        <p className="text-sm px-1 py-6" style={{ color: "#7880a0" }}>Loading endpoints…</p>
      ) : error ? (
        <p className="text-sm px-1 py-6" style={{ color: "#f87171" }}>{error.message}</p>
      ) : (
        <>
          {/* Endpoints */}
          <div className="space-y-3 mb-6">
            {endpoints.map((ep) => (
              <div key={ep.id} className="rounded-2xl p-4" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm truncate mb-0.5" style={{ color: "#e8eaf4", fontWeight: 600, fontFamily: "JetBrains Mono, monospace", fontSize: "0.78rem" }}>{ep.url}</p>
                    <span className="text-xs px-1.5 py-0.5 rounded" style={{ background: ep.enabled ? "rgba(52,211,153,0.1)" : "rgba(255,255,255,0.05)", color: ep.enabled ? "#34d399" : "#7880a0", fontWeight: 600 }}>
                      {ep.enabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Toggle checked={ep.enabled} onChange={(v) => handleToggle(ep.id, v)} />
                    <button onClick={() => handleDelete(ep.id)} className="p-1.5 rounded-lg" style={{ color: "#4a5270" }}><Trash2 size={13} /></button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ep.events.map((ev) => (
                    <span key={ev} className="text-xs px-2 py-0.5 rounded" style={{ background: "rgba(99,102,241,0.08)", color: "#a5b4fc", fontWeight: 500, fontFamily: "JetBrains Mono, monospace" }}>{ev}</span>
                  ))}
                </div>
              </div>
            ))}

            {endpoints.length === 0 && (
              <EmptyState icon={<Webhook size={20} />} title="No endpoints yet" desc="Add an endpoint to receive real-time events when links are clicked, created, or bio pages are viewed." cta="Add endpoint" onCta={() => setShowAdd(true)} />
            )}
          </div>

          {/* Deliveries log for the first endpoint */}
          {endpoints.length > 0 && <DeliveriesLog webhookId={endpoints[0].id} />}
        </>
      )}

      {showAdd && <AddEndpointModal onClose={() => setShowAdd(false)} onCreated={() => { refetch(); ctx.refetchUsage(); }} />}
    </div>
  );
}
