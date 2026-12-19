"use client";

import { useState } from "react";

/** Remove a card from the count (soft: kept, flagged), or put it back. */
export function RemoveButton({ id, restore = false }: { id: string; restore?: boolean }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    let reason = "";
    if (!restore) {
      reason = window.prompt("Why remove this card? (for example: filed twice, wrong chapter)")?.trim() ?? "";
      if (!reason) return;
    } else if (!window.confirm("Put this card back in the count?")) return;
    setBusy(true);
    const res = await fetch("/health-card/api/remove", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, reason, restore }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res || !body?.ok) {
      window.alert(body?.error ?? "No signal. Please try again.");
      return;
    }
    window.location.reload();
  }
  return restore ? (
    <button type="button" className="hc-link" onClick={go} disabled={busy}>
      Put back
    </button>
  ) : (
    <button type="button" className="hc-btn hc-ghost" style={{ color: "#c0262d" }} onClick={go} disabled={busy}>
      {busy ? "Removing…" : "Remove"}
    </button>
  );
}
