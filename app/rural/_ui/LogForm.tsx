"use client";
import { startTransition, useActionState, useRef, useState } from "react";
import { useDraft } from "./Draft";
import type { FormState } from "@/lib/rural/form-state";
import { dict, tr, type Lang } from "@/lib/rural/i18n";

type Props = {
  draftKey: string;
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  kinds: readonly { key: string; label: string; icon: string }[];
  stages: readonly { key: string; label: string }[];
  today: string; currentStage: string; lang: Lang;
};

export function LogForm({ draftKey, action: act, kinds, stages, today, currentStage, lang }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  useDraft(draftKey, formRef);
  const t = dict(lang);
  const [state, action, pending] = useActionState(act, undefined);
  const [kind, setKind] = useState("");
  return (
    <form ref={formRef} onSubmit={(ev) => { ev.preventDefault(); const fd = new FormData(ev.currentTarget); startTransition(() => action(fd)); }} className="space-y-4">
      <div>
        <div className="label">{t.kind}</div>
        <div className="grid grid-cols-2 gap-2">
          {kinds.map((k) => (
            <label key={k.key} className={`card flex cursor-pointer items-center gap-2 p-3 text-sm font-medium ${kind === k.key ? "ring-2 ring-[#FD7215]" : ""}`}>
              <input type="radio" name="kind" value={k.key} className="sr-only" onChange={() => setKind(k.key)} />
              <span className="text-lg">{k.icon}</span>{tr(t.kinds, k.key, k.label)}
            </label>
          ))}
        </div>
      </div>
      <div>
        <label className="label">{t.what}</label>
        <input name="title" className="field" placeholder={t.whatEg} required />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label">{t.when}</label><input type="date" name="happened_on" defaultValue={today} max={today} className="field" required /></div>
        <div><label className="label">{t.people}</label><input name="people_count" inputMode="numeric" className="field" placeholder={t.optional} /></div>
      </div>
      <details className="card p-3">
        <summary className="cursor-pointer text-sm font-semibold text-[#000066]">{t.more}</summary>
        <div className="mt-3 space-y-3">
          <div><label className="label">{t.photo}</label><input type="file" name="photo" accept="image/*" capture="environment" className="field" /></div>
          <div><label className="label">{t.note}</label><textarea name="note" rows={3} className="field" placeholder={t.noteEg} /></div>
          <div>
            <label className="label">{t.moveStage}</label>
            <select name="stage_after" defaultValue="" className="field">
              <option value="">{t.keepAs(tr(t.stages, currentStage, stages.find((s) => s.key === currentStage)?.label ?? currentStage))}</option>
              {stages.map((s) => <option key={s.key} value={s.key}>{tr(t.stages, s.key, s.label)}</option>)}
            </select>
          </div>
        </div>
      </details>
      {state?.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? t.saving : t.saveHelp}</button>
    </form>
  );
}
