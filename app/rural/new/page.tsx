import { getRuralAccess } from "@/lib/rural/access";
import { BUSINESS_TYPES } from "@/lib/rural/constants";
import { currentLang } from "@/lib/rural/lang";
import { dict } from "@/lib/rural/i18n";
import { NoAccess, Shell } from "../_ui/Shell";
import { NewForm } from "../_ui/NewForm";
import { LangToggle } from "../_ui/LangToggle";

export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const a = await getRuralAccess();
  if (!a.ok) return <NoAccess title={a.signedIn ? undefined : "Sign in to continue"} reason={a.reason} signIn={!a.signedIn} />;
  const v = a.viewer;
  const { c } = await searchParams;
  const lang = await currentLang();
  const t = dict(lang);
  const pick = v.national || v.chapters.length > 1;
  const chapters = pick ? v.chapters.map(({ id, name }) => ({ id, name })) : null;
  return (
    <Shell v={v} back={{ href: c ? `/rural/chapter?c=${c}` : "/rural/chapter", label: "Back" }}>
      <LangToggle lang={lang} />
      <h1 className="text-xl font-black text-[#000066]">{t.newTitle}</h1>
      <p className="mb-4 text-sm text-black/55">{pick ? t.newPickChapter : t.newBelongs(v.chapters[0].name)} {t.newTime}</p>
      <NewForm businessTypes={BUSINESS_TYPES} chapters={chapters} defaultChapter={c} lang={lang} />
    </Shell>
  );
}
