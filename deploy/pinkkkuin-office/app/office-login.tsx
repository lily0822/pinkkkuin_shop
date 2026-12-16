"use client";

import { useState, type FormEvent } from "react";
import { officeBackendName, type OfficeEnvironment } from "./office-environment";

export default function OfficeLogin({ environment }: { environment: OfficeEnvironment }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/backend/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || "登入失敗。");
      window.location.reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "登入失敗。");
      setBusy(false);
    }
  }

  return (
    <main className="ai-office-page">
      {environment === "staging" && <div className="office-staging-badge" role="note" aria-label="目前連線測試站（Staging）">STAGING</div>}
      <section className="office-access">
        <h1>Pinkkkuin AI 辦公室</h1>
        <p>請先登入{officeBackendName(environment)}帳號（跟後台同一組密碼）。</p>
        <form className="office-login" onSubmit={submit}>
          <label>後台密碼
            <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {error && <p role="alert" className="office-import-warning">{error}</p>}
          <button type="submit" disabled={busy || !password}>{busy ? "登入中…" : "登入"}</button>
        </form>
      </section>
    </main>
  );
}
