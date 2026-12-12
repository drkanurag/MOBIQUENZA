import { useState } from "react";
import type { FormEvent } from "react";
import { X } from "lucide-react";
import { authenticate } from "../../api.js";
import { useAppState } from "../../context/AppStateContext.js";

export function AuthModal() {
  const { authOpen, setAuthOpen, setSession, showToast } = useAppState();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!authOpen) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const session = await authenticate(email, password, mode);
      setSession(session);
      setAuthOpen(false);
      showToast(mode === "login" ? "Signed in to MOBIQUENZA" : "Account created");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setAuthOpen(false)}>
      <section className="modal-panel" style={{ maxWidth: 420, padding: 28 }} role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2 id="auth-modal-title" style={{ margin: 0, fontSize: 22 }}>
            {mode === "login" ? "Sign in to MOBIQUENZA" : "Create your account"}
          </h2>
          <button type="button" className="btn btn-ghost" style={{ padding: 6 }} onClick={() => setAuthOpen(false)} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="segmented" style={{ width: "100%", marginBottom: 18 }}>
          <button type="button" style={{ flex: 1 }} className={mode === "login" ? "is-active" : ""} onClick={() => { setMode("login"); setError(""); }}>
            Sign in
          </button>
          <button type="button" style={{ flex: 1 }} className={mode === "register" ? "is-active" : ""} onClick={() => { setMode("register"); setError(""); }}>
            Create account
          </button>
        </div>

        <form onSubmit={(e) => void onSubmit(e)} style={{ display: "grid", gap: 14 }}>
          <div className="field">
            <label htmlFor="auth-email">Email address</label>
            <input id="auth-email" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              className="input"
              type="password"
              required
              minLength={mode === "register" ? 12 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode === "register" && <span style={{ fontSize: 11.5 }}>Minimum 12 characters.</span>}
          </div>
          {error && (
            <div role="alert" style={{ padding: 10, borderRadius: 10, background: "var(--danger-soft)", color: "var(--danger)", fontSize: 13 }}>
              {error}
            </div>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
      </section>
    </div>
  );
}
