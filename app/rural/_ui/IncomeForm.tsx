"use client";
import { startTransition, useActionState } from "react";
import type { FormState } from "@/lib/rural/form-state";

export function IncomeForm({ action: act, thisMonth }: { action: (p: FormState, f: FormData) => Promise<FormState>; thisMonth: string }) {
  const [state, action, pending] = useActionState(act, undefined);
  return (
    <form onSubmit={(ev) => { ev.preventDefault(); const fd = new FormData(ev.currentTarget); startTransition(() => action(fd)); }} className="card space-y-3 p-4">
      <div><label className="label">Month *</label><input type="month" name="month" defaultValue={thisMonth} max={thisMonth} className="field" required /></div>
      <div><label className="label">Income that month (₹) *</label><input name="amount" inputMode="numeric" className="field" placeholder="e.g. 10000" required /></div>
      <div><label className="label">Note</label><input name="note" className="field" placeholder="optional, e.g. festival orders" /></div>
      <p className="text-xs text-black/50">Adding the same month again replaces the earlier figure.</p>
      {state?.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Save income"}</button>
    </form>
  );
}
