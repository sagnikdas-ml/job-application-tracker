"use client";

import { type FormEvent, useState } from "react";
import { Icon } from "./ui";

export function Wordmark({ size = "md" }: { size?: "md" | "lg" }) {
  return <span className={`wordmark ${size}`}>hunt<i>.</i></span>;
}

export default function Login({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (response.ok) { onUnlock(); return; }
      setError(response.status === 401 ? "That's not it. Try again." : "Login is unavailable right now.");
      setPassword("");
    } catch { setError("Can't reach the server. Check your connection."); }
    finally { setBusy(false); }
  }

  return <main className="login">
    <div className="login-glow" aria-hidden="true"><i /><i /><i /></div>
    <form className="login-card" onSubmit={submit}>
      <Wordmark size="lg" />
      <p>Your job search in Europe, in one calm place.</p>
      <label className="login-field">
        <Icon name="lock" size={17} />
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" aria-label="Password" autoComplete="current-password" autoFocus required />
        <button type="submit" className="btn primary" disabled={busy || !password} aria-label="Unlock">{busy ? "…" : <Icon name="arrowRight" size={17} />}</button>
      </label>
      <small className={error ? "error" : ""} role={error ? "alert" : undefined}>{error || "Private. Your session lasts 12 hours."}</small>
    </form>
  </main>;
}
