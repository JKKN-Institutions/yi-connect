"use client";
import { useTransition } from "react";
import { setRuralLang } from "@/app/rural/actions/lang";
import type { Lang } from "@/lib/rural/i18n";

export function LangToggle({ lang }: { lang: Lang }) {
  const [pending, start] = useTransition();
  const btn = (l: Lang, label: string) => (
    <button type="button" data-lang={l} aria-pressed={lang === l} disabled={pending}
      onClick={() => start(async () => { await setRuralLang(l); })}
      className={`rounded-full px-3 py-1 text-sm font-semibold ${lang === l ? "bg-[#000066] text-white" : "text-[#000066]"}`}>{label}</button>
  );
  return <div className="mb-3 inline-flex rounded-full bg-white p-1 ring-1 ring-[#000066]/15">{btn("en", "English")}{btn("ta", "தமிழ்")}</div>;
}
