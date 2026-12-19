"use client";

import { useState, useSyncExternalStore } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { readQueue, storageKeys } from "@/lib/health-card-national/queue";

/**
 * Sign in with a one-time code by email: no password. Same Supabase email login
 * Yi Recognitions uses (signInWithOtp + verifyOtp); the same email also carries a
 * link, which lands on /auth/callback and comes back here.
 * Anyone in any chapter may file, so a first-time email gets a login made for it
 * (shouldCreateUser). Yi Connect's own sign-up trigger ignores emails that are not
 * on its approved list, so this gives no Yi Connect dashboard access.
 */
export function HealthCardSignIn() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // cards kept on this phone that still need sending (0 while rendering on the server)
  const unsent = useSyncExternalStore(
    () => () => {},
    () => readQueue(localStorage, storageKeys("live").queue).length,
    () => 0
  );

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const to = email.trim().toLowerCase();
    if (!to) return;
    setBusy(true);
    setMsg(null);
    const { error } = await createBrowserSupabaseClient().auth.signInWithOtp({
      email: to,
      options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/auth/callback?next=/health-card` },
    });
    setBusy(false);
    if (error) {
      setMsg({ ok: false, text: "We couldn't send the email. Check the address, wait a minute and try again." });
      return;
    }
    setSentTo(to);
    setMsg({ ok: true, text: `We sent a 6-digit code to ${to}. Type it below. (It can take a minute; check spam too.)` });
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!sentTo) return;
    setBusy(true);
    setMsg(null);
    const { error } = await createBrowserSupabaseClient().auth.verifyOtp({ email: sentTo, token: code.replace(/\s+/g, ""), type: "email" });
    if (error) {
      setBusy(false);
      setMsg({ ok: false, text: "That code didn't work. Check it, or send a new one. Only the newest code works." });
      return;
    }
    window.location.reload();
  }

  return (
    <>
    {unsent > 0 && (
      <section className="hc-unsent" role="alert" data-testid="unsent">
        <strong>{unsent === 1 ? "1 card is NOT SENT yet" : `${unsent} cards are NOT SENT yet`}</strong>
        <div>It is saved on this phone. Sign in below and it will send.</div>
      </section>
    )}
    <section className="hc-card">
      <h2 style={{ margin: 0, color: "#000066", fontSize: "1.2rem" }}>Sign in to file</h2>
      <p className="hc-muted" style={{ margin: ".3rem 0 0" }}>
        No password. We email you a code. Any Yi member of any chapter can file.
      </p>
      {!sentTo ? (
        <form onSubmit={send}>
          <div className="hc-q">
            <label className="hc-label" htmlFor="hc-email">
              Your email
            </label>
            <input id="hc-email" type="email" inputMode="email" autoComplete="email" className="hc-field" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <button type="submit" className="hc-btn hc-primary hc-wide" style={{ marginTop: "1rem" }} disabled={busy}>
            {busy ? "Sending…" : "Email me a code"}
          </button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <div className="hc-q">
            <label className="hc-label" htmlFor="hc-code">
              Code from the email
            </label>
            <input
              id="hc-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="hc-field"
              style={{ letterSpacing: ".3em", fontSize: "1.3rem" }}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="hc-btn hc-primary hc-wide" style={{ marginTop: "1rem" }} disabled={busy}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          <button
            type="button"
            className="hc-link"
            style={{ marginTop: ".9rem" }}
            onClick={() => {
              setSentTo(null);
              setCode("");
              setMsg(null);
            }}
          >
            Use a different email
          </button>
        </form>
      )}
      {msg && (
        <p role="status" style={{ marginTop: ".9rem", fontWeight: 600, color: msg.ok ? "#229434" : "#c0262d" }}>
          {msg.text}
        </p>
      )}
    </section>
    </>
  );
}
