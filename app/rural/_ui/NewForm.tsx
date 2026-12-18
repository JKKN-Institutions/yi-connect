"use client";
import { startTransition, useActionState, useRef, useState } from "react";
import { useDraft } from "./Draft";
import { createEntrepreneur } from "@/app/rural/actions/entrepreneurs";
import { dict, tr, type Lang } from "@/lib/rural/i18n";

type Props = { businessTypes: string[]; chapters: { id: string; name: string }[] | null; defaultChapter?: string; lang: Lang };

export function NewForm({ businessTypes, chapters, defaultChapter, lang }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  useDraft("new", formRef);
  const t = dict(lang);
  const [state, action, pending] = useActionState(createEntrepreneur, undefined);
  const v = state?.values ?? {};
  const [same, setSame] = useState(v.same_whatsapp !== undefined ? v.same_whatsapp === "on" : true);
  return (
    <form ref={formRef} onSubmit={(ev) => { ev.preventDefault(); const fd = new FormData(ev.currentTarget); startTransition(() => action(fd)); }} className="space-y-4">
      {chapters && (
        <div>
          <label className="label">{t.chapter}</label>
          <select name="chapter_id" defaultValue={v.chapter_id ?? defaultChapter ?? ""} className="field" required>
            <option value="">{t.pickChapter}</option>
            {chapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      <fieldset className="card space-y-3 p-4">
        <legend className="px-1 text-sm font-bold text-[#000066]">{t.aboutPerson}</legend>
        <div><label className="label">{t.fullName}</label><input name="full_name" defaultValue={v.full_name} className="field" required /></div>
        <div><label className="label">{t.mobile}</label><input name="phone" defaultValue={v.phone} inputMode="numeric" className="field" placeholder={t.digits} required /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="same_whatsapp" checked={same} onChange={(e) => setSame(e.target.checked)} className="h-5 w-5 accent-[#FD7215]" /> {t.sameWhatsapp}</label>
        {!same && <div><label className="label">{t.whatsapp}</label><input name="whatsapp" defaultValue={v.whatsapp} inputMode="numeric" className="field" /></div>}
        <div><label className="label">{t.email}</label><input name="email" type="email" defaultValue={v.email} className="field" /></div>
        <div><label className="label">{t.photoPerson}</label><input name="photo" type="file" accept="image/*" capture="user" className="field" /></div>
      </fieldset>
      <fieldset className="card space-y-3 p-4">
        <legend className="px-1 text-sm font-bold text-[#000066]">{t.aboutBusiness}</legend>
        <div><label className="label">{t.businessName}</label><input name="business_name" defaultValue={v.business_name} className="field" /></div>
        <div>
          <label className="label">{t.businessType}</label>
          <select name="business_type" defaultValue={v.business_type ?? ""} className="field" required>
            <option value="">{t.pickOne}</option>
            {businessTypes.map((b) => <option key={b} value={b}>{tr(t.biz, b, b)}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div><label className="label">{t.village}</label><input name="village" defaultValue={v.village} className="field" /></div>
          <div><label className="label">{t.district}</label><input name="district" defaultValue={v.district} className="field" /></div>
        </div>
        <div><label className="label">{t.income}</label><input name="start_monthly_income" defaultValue={v.start_monthly_income} inputMode="numeric" className="field" placeholder={t.eg4000} /><p className="mt-1 text-xs text-black/50">{t.incomeHint}</p></div>
        <div><label className="label">{t.logo}</label><input name="logo" type="file" accept="image/*" className="field" /></div>
      </fieldset>
      <label className="card flex gap-3 p-4 text-sm">
        <input type="checkbox" name="consent" className="mt-0.5 h-5 w-5 shrink-0 accent-[#229434]" defaultChecked={v.consent === "on"} />
        <span><b>{t.consentLead}</b> {t.consentText} {t.consentYes}</span>
      </label>
      {state?.error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{state.error}</p>}
      <button className="btn btn-primary w-full" disabled={pending}>{pending ? t.saving : t.save}</button>
    </form>
  );
}
