"use client";

import { useState } from "react";

const REASONS = ["Filed twice", "Wrong chapter", "Wrong date", "Not a Yi activity"];

/**
 * A card's actions on the Chair's page: Correct, and Remove from the count (soft: the card
 * is kept and flagged, and can be put back). Remove asks why, on the page itself.
 * `demo`: nothing is sent; the page only shows what would happen.
 */
export function RemoveButton({ id, restore = false, demo = false, correctHref }: { id: string; restore?: boolean; demo?: boolean; correctHref?: string }) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  async function go() {
    const why = reason.trim();
    if (!restore && !why) return;
    setProblem(null);
    if (demo) {
      setProblem("This is the demo: nothing was changed.");
      return;
    }
    setBusy(true);
    const res = await fetch("/health-card/api/remove", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, reason: why, restore }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res || !body?.ok) {
      setProblem(body?.error ?? "No signal. Please try again.");
      return;
    }
    window.location.reload();
  }

  if (!asking) {
    return restore ? (
      <button type="button" className="hc-btn hc-ghost" onClick={() => setAsking(true)}>
        Put back
      </button>
    ) : (
      <div className="hc-item-actions">
        {correctHref && (
          <a className="hc-btn hc-ghost" href={correctHref}>
            Correct
          </a>
        )}
        <button type="button" className="hc-btn hc-quiet" onClick={() => setAsking(true)}>
          Remove
        </button>
      </div>
    );
  }

  return (
    <div className="hc-sheet" data-testid="remove-sheet">
      {restore ? (
        <span className="hc-sublabel">Put this card back in the count?</span>
      ) : (
        <>
          <label className="hc-sublabel" htmlFor={`hc-why-${id}`}>
            Why remove this card?
          </label>
          <p className="hc-hint">It is taken out of the count, not deleted. You can put it back any time.</p>
          <div className="hc-reasons">
            {REASONS.map((r) => (
              <button key={r} type="button" className="hc-quick-btn" aria-pressed={reason === r} onClick={() => setReason(r)}>
                {r}
              </button>
            ))}
          </div>
          <input id={`hc-why-${id}`} className="hc-field" value={reason} placeholder="Or type the reason" onChange={(e) => setReason(e.target.value)} />
        </>
      )}
      {problem && (
        <p className="hc-msg" role="status">
          {problem}
        </p>
      )}
      <div className="hc-sheet-actions">
        <button type="button" className="hc-btn hc-ghost hc-wide" onClick={go} disabled={busy || (!restore && !reason.trim())}>
          {busy ? (restore ? "Putting back…" : "Removing…") : restore ? "Yes, put it back" : "Remove from the count"}
        </button>
        <button
          type="button"
          className="hc-btn hc-quiet hc-wide"
          onClick={() => {
            setAsking(false);
            setProblem(null);
          }}
        >
          {restore ? "Leave it removed" : "Keep the card"}
        </button>
      </div>
    </div>
  );
}
