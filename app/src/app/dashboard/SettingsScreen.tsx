import { useState } from "react";
import { useMutation } from "@apollo/client";
import { Input, ScreenHeader } from "./shared";
import { AlertTriangle } from "lucide-react";
import type { DashboardCtx } from "./types";
import { RESET_PASSWORD, DELETE_ACCOUNT } from "../../graphql/operations";
import { useAuth } from "../../lib/auth";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <label className="block text-xs mb-1.5" style={{ color: "#c4c9e2", fontWeight: 600 }}>{label}</label>
      <div className="px-3 py-2.5 rounded-xl text-sm" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", color: "#e8eaf4" }}>
        {value || "—"}
      </div>
    </div>
  );
}

export function SettingsScreen({ ctx }: { ctx: DashboardCtx }) {
  const { signIn } = useAuth();
  const name = ctx.user?.name ?? "";
  const email = ctx.user?.email ?? "";

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [showDangerZone, setShowDangerZone] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [resetPassword, pwState] = useMutation<{ resetPassword: { token: string } }>(RESET_PASSWORD);
  const [deleteAccount, delState] = useMutation(DELETE_ACCOUNT);

  const pwError = confirmPw && newPw !== confirmPw ? "Passwords don't match" : undefined;
  const canUpdatePw = !!currentPw && newPw.length >= 8 && !pwError && !pwState.loading;
  const deleteEnabled = deleteConfirm === "delete my account" && !delState.loading;

  const handleUpdatePw = async () => {
    setPwMsg(null);
    try {
      const res = await resetPassword({ variables: { oldPassword: currentPw, newPassword: newPw } });
      const token = res.data?.resetPassword?.token;
      if (token) signIn(token);
      setPwMsg({ ok: true, text: "Password updated." });
      setCurrentPw(""); setNewPw(""); setConfirmPw("");
    } catch (e) {
      setPwMsg({ ok: false, text: e instanceof Error ? e.message : "Could not update password." });
    }
  };

  const handleDelete = async () => {
    try {
      await deleteAccount();
      ctx.signOut();
    } catch {
      // remains on the page; error path is rare (re-auth handles most)
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-2xl">
      <ScreenHeader title="Settings" />

      {/* Profile */}
      <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
        <h2 className="mb-4" style={{ fontWeight: 700, fontSize: "0.95rem", color: "#e8eaf4" }}>Profile</h2>
        <div className="flex items-center gap-4 mb-5">
          <div className="w-12 h-12 rounded-full flex items-center justify-center text-white shrink-0" style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 700, fontSize: "1.1rem" }}>{initials(name)}</div>
          <p className="text-xs" style={{ color: "#4a5270" }}>Member since your account was created.</p>
        </div>
        <div className="space-y-3">
          <ReadOnlyField label="Full name" value={name} />
          <ReadOnlyField label="Email address" value={email} />
        </div>
      </div>

      {/* Password */}
      <div className="rounded-2xl p-5" style={{ background: "#0d1528", border: "1px solid rgba(255,255,255,0.07)" }}>
        <h2 className="mb-4" style={{ fontWeight: 700, fontSize: "0.95rem", color: "#e8eaf4" }}>Change password</h2>
        <div className="space-y-3 mb-4">
          <Input label="Current password" type="password" placeholder="••••••••" value={currentPw} onChange={setCurrentPw} />
          <Input label="New password" type="password" placeholder="••••••••" value={newPw} onChange={setNewPw} hint="Minimum 8 characters." />
          <Input label="Confirm new password" type="password" placeholder="••••••••" value={confirmPw} onChange={setConfirmPw} error={pwError} />
        </div>
        {pwMsg && <p className="text-sm mb-3" style={{ color: pwMsg.ok ? "#34d399" : "#f87171" }}>{pwMsg.text}</p>}
        <button disabled={!canUpdatePw} onClick={handleUpdatePw} className="px-4 py-2 rounded-xl text-sm text-white" style={{ background: canUpdatePw ? "linear-gradient(135deg, #6366f1, #22d3ee)" : "rgba(255,255,255,0.06)", fontWeight: 700, opacity: canUpdatePw ? 1 : 0.5 }}>
          {pwState.loading ? "Updating…" : "Update password"}
        </button>
      </div>

      {/* Danger zone */}
      <div className="rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(239,68,68,0.2)" }}>
        <button
          className="w-full flex items-center justify-between px-5 py-4"
          style={{ background: "rgba(239,68,68,0.04)" }}
          onClick={() => setShowDangerZone((d) => !d)}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} style={{ color: "#ef4444" }} />
            <span className="text-sm" style={{ color: "#ef4444", fontWeight: 700 }}>Danger zone</span>
          </div>
          <span className="text-xs" style={{ color: "#4a5270" }}>{showDangerZone ? "▲" : "▼"}</span>
        </button>

        {showDangerZone && (
          <div className="px-5 pb-5 pt-3" style={{ background: "rgba(239,68,68,0.02)" }}>
            <h3 className="mb-1" style={{ color: "#e8eaf4", fontWeight: 700, fontSize: "0.9rem" }}>Delete account</h3>
            <p className="text-sm mb-4" style={{ color: "#7880a0", lineHeight: 1.6 }}>
              This will permanently delete your account, all links, analytics, domains, and bio pages. If you have an active Starter or Pro subscription, it will be cancelled immediately. <strong style={{ color: "#ef4444" }}>This cannot be undone.</strong>
            </p>
            <div className="mb-3">
              <Input
                label='Type "delete my account" to confirm'
                placeholder="delete my account"
                value={deleteConfirm}
                onChange={setDeleteConfirm}
              />
            </div>
            <button
              disabled={!deleteEnabled}
              onClick={handleDelete}
              className="px-4 py-2 rounded-xl text-sm"
              style={{
                background: deleteEnabled ? "rgba(239,68,68,0.15)" : "rgba(255,255,255,0.04)",
                border: deleteEnabled ? "1px solid rgba(239,68,68,0.4)" : "1px solid rgba(255,255,255,0.07)",
                color: deleteEnabled ? "#ef4444" : "#3a4060",
                fontWeight: 700,
                opacity: deleteEnabled ? 1 : 0.6,
              }}
            >
              {delState.loading ? "Deleting…" : "Delete my account"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
