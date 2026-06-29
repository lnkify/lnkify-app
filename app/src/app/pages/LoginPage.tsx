import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@apollo/client";
import { LOGIN } from "../../graphql/operations";
import { useAuth } from "../../lib/auth";

export function LoginPage() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [login, { loading, error }] = useMutation<{ login: { token: string } }>(LOGIN);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await login({ variables: { email, password } });
      const token = res.data?.login.token;
      if (token) signIn(token);
    } catch {
      // Surfaced via the `error` returned by useMutation; nothing to do here.
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: "var(--bg)" }}>
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm rounded-2xl p-7"
        style={{ background: "var(--panel)", border: "1px solid var(--border)" }}
      >
        <h1 className="text-xl mb-1" style={{ fontWeight: 700 }}>Sign in</h1>
        <p className="text-sm mb-6" style={{ color: "var(--text-dim)" }}>Welcome back to lnkify.</p>

        <label className="block text-xs mb-1.5" style={{ color: "var(--text-dim)" }}>Email</label>
        <input
          type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email"
          className="w-full mb-4 px-3 py-2 rounded-lg text-sm outline-none"
          style={{ background: "var(--panel-2)", border: "1px solid var(--border)", color: "var(--text)" }}
        />
        <label className="block text-xs mb-1.5" style={{ color: "var(--text-dim)" }}>Password</label>
        <input
          type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password"
          className="w-full mb-5 px-3 py-2 rounded-lg text-sm outline-none"
          style={{ background: "var(--panel-2)", border: "1px solid var(--border)", color: "var(--text)" }}
        />

        {error && <p className="text-sm mb-4" style={{ color: "#f87171" }}>{error.message}</p>}

        <button
          type="submit" disabled={loading}
          className="w-full py-2.5 rounded-lg text-sm text-white"
          style={{ background: "linear-gradient(135deg, #6366f1, #22d3ee)", fontWeight: 600, opacity: loading ? 0.6 : 1 }}
        >
          {loading ? "Signing in…" : "Sign in"}
        </button>

        <p className="text-sm mt-5 text-center" style={{ color: "var(--text-dim)" }}>
          New to lnkify?{" "}
          <Link to="/auth/signup" style={{ color: "var(--accent-2)" }}>Create an account</Link>
        </p>
      </form>
    </div>
  );
}
