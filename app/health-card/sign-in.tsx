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
          <div className="hc-unsent-head">
            <strong>{unsent === 1 ? "1 card is NOT SENT yet" : `${unsent} cards are NOT SENT yet`}</strong>
          </div>
          <div>It is saved on this phone. Sign in below and it will send.</div>
        </section>
      )}
      <section className="hc-signin">
        <div className="hc-two" aria-hidden>
          <i data-on />
          <i data-on={sentTo ? true : undefined} />
        </div>
        {!sentTo ? (
          <form onSubmit={send}>
            <h2 className="hc-title">Sign in to file a card</h2>
            <p className="hc-lead">No password. We email you a code. Any Yi member of any chapter can file.</p>
            <div className="hc-q">
              <label className="hc-label" htmlFor="hc-email">
                Your email
              </label>
              <input
                id="hc-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                placeholder="you@example.com"
                className="hc-field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="hc-btn hc-primary hc-wide" disabled={busy}>
              {busy ? (
                <>
                  <span className="hc-spin" aria-hidden /> Sending…
                </>
              ) : (
                "Email me a code"
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={verify}>
            <h2 className="hc-title">Type the code we emailed you</h2>
            <p className="hc-lead">
              Sent to <b>{sentTo}</b>. It can take a minute. Check spam too.
            </p>
            <div className="hc-q">
              <label className="hc-label" htmlFor="hc-code">
                Code from the email
              </label>
              <input
                id="hc-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                className="hc-field hc-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                autoFocus
              />
            </div>
            <button type="submit" className="hc-btn hc-primary hc-wide" disabled={busy}>
              {busy ? (
                <>
                  <span className="hc-spin" aria-hidden /> Checking…
                </>
              ) : (
                "Sign in"
              )}
            </button>
            <button
              type="button"
              className="hc-link hc-textbtn"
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
        {msg && !(msg.ok && sentTo) && (
          <p role="status" className={msg.ok ? "hc-msg hc-msg-ok" : "hc-msg hc-msg-bad"}>
            {msg.text}
          </p>
        )}
      </section>
    </>
  );
}
