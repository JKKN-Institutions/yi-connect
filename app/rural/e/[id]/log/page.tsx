import { getRuralAccess } from "@/lib/rural/access";
import { HELP_KINDS, STAGES } from "@/lib/rural/constants";
import { indiaToday } from "@/lib/rural/db";
import { currentLang } from "@/lib/rural/lang";
import { dict } from "@/lib/rural/i18n";
import { logHelp } from "@/app/rural/actions/entrepreneurs";
import { NoAccess, Shell } from "../../../_ui/Shell";
import { loadFor } from "../../../_ui/EntrepreneurView";
import { LogForm } from "../../../_ui/LogForm";
import { LangToggle } from "../../../_ui/LangToggle";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const a = await getRuralAccess();
  if (!a.ok) return <NoAccess title={a.signedIn ? undefined : "Sign in to continue"} reason={a.reason} signIn={!a.signedIn} />;
  const v = a.viewer;
  const r = await loadFor(v, (await params).id);
  if ("deny" in r) return r.deny;
  const { e } = r;
  const lang = await currentLang();
  const t = dict(lang);
  return (
    <Shell v={v} back={{ href: `/rural/e/${e.id}`, label: e.full_name }}>
      <LangToggle lang={lang} />
      <h1 className="text-xl font-black text-[#000066]">{t.logTitle(e.full_name)}</h1>
      <p className="mb-4 text-sm text-black/55">{e.ri_code} · {t.logSteps}</p>
      <LogForm draftKey={`log-${e.id}`} action={logHelp.bind(null, e.id)} kinds={HELP_KINDS} stages={STAGES} today={indiaToday()} currentStage={e.stage} lang={lang} />
    </Shell>
  );
}
