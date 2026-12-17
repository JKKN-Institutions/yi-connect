"use client";
import { startTransition, useActionState, useState } from "react";
import { endRole, grantRole, type TeamState } from "@/app/rural/actions/team";

function Msg({ s }: { s: TeamState }) {
  if (s?.error) return <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{s.error}</p>;
  if (s?.ok) return <p className="rounded-lg bg-[#229434]/10 p-3 text-sm font-medium text-[#229434]">{s.ok}</p>;
  return null;
}

export function GrantForm({ chapters, roles }: { chapters: { id: string; name: string }[]; roles: readonly { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState(grantRole, undefined);
  const v = state?.values ?? {};
  const [role, setRole] = useState(v.role ?? "ri_chair");
  return (
    <form key={state?.ok} className="space-y-3" onSubmit={(ev) => { ev.preventDefault(); const fd = new FormData(ev.currentTarget); startTransition(() => action(fd)); }}>
      <div><label className="label" htmlFor="t-email">Their Yi Connect email *</label><input id="t-email" name="email" type="email" defaultValue={v.email} className="field" required /></div>
      <div>
        <label className="label" htmlFor="t-role">RI role *</label>
        <select id="t-role" name="role" value={role} onChange={(e) => setRole(e.target.value)} className="field">
          {roles.map((r) => <option key={r.key} value={r.key}>{r.label} (one chapter)</option>)}
          <option value="rural_admin">National RI team (all of India)</option>
        </select>
      </div>
      {role !== "rural_admin" && (
        <div>
          <label className="label" htmlFor="t-chapter">Chapter *</label>
          <select id="t-chapter" name="chapter_id" defaultValue={v.chapter_id ?? ""} className="field" required>
            <option value="">Pick a chapter</option>
            {chapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      <Msg s={state} />
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Add to RI team"}</button>
    </form>
  );
}

export function EndRoleButton({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(endRole, undefined);
  return (
    <form onSubmit={(ev) => { ev.preventDefault(); const fd = new FormData(ev.currentTarget); startTransition(() => action(fd)); }} aria-label={`Remove ${name}`}>
      <input type="hidden" name="id" value={id} />
      <button className="text-xs font-semibold text-red-600 underline" disabled={pending}>{pending ? "…" : "Remove"}</button>
      <Msg s={state} />
    </form>
  );
}
