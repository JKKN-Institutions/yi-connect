import { HealthCardSignIn } from "./sign-in";
import { SmartForm } from "./smart-form";
import { CARD_COLS, chairChapterLabels, getHcUser, hcDb, HC_TABLE, loadChapterOptions, loadProfile, type HcCardRow } from "@/lib/health-card-national/server";
import { fromNationalAnswers, indiaToday } from "@/lib/health-card-national/smart-form";

export const dynamic = "force-dynamic";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="hc-top">
        <h1>Yi Chapter Health Card</h1>
        <p>One card per activity. It counts the moment you file it.</p>
      </header>
      <div className="hc-stripe" />
      <main className="hc-wrap">{children}</main>
    </>
  );
}

export default async function HealthCardPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const user = await getHcUser();
  if (!user) {
    return (
      <Shell>
        <HealthCardSignIn />
        <p className="hc-muted" style={{ marginTop: "1rem" }}>
          Want to see it first? <a className="hc-link" href="/health-card/demo">Try the demo</a> (nothing is saved).
        </p>
      </Shell>
    );
  }

  const [chapters, profile, chairOf] = await Promise.all([loadChapterOptions(), loadProfile(user), chairChapterLabels()]);

  if (edit) {
    const { data } = /^[0-9a-f-]{36}$/i.test(edit)
      ? await hcDb().from(HC_TABLE).select(CARD_COLS).eq("id", edit).maybeSingle()
      : { data: null };
    const card = data as HcCardRow | null;
    if (!card || !chairOf.includes(card.chapter_label)) {
      return (
        <Shell>
          <section className="hc-unsent" role="alert">
            <strong>You can&apos;t correct this card.</strong>
            <div>Only the Chair or Co-Chair of the card&apos;s chapter can correct it. If that is you, ask the national team to check your chapter role in Yi Connect.</div>
          </section>
          <p style={{ marginTop: "1rem" }}>
            <a className="hc-link" href="/health-card">Back to the Health Card</a>
          </p>
        </Shell>
      );
    }
    return (
      <SmartForm
        mode="live"
        chapters={chapters.filter((c) => chairOf.includes(c.label))}
        profile={{ name: "", role: "", email: card.filer_email, chapterLabel: card.chapter_label }}
        today={indiaToday()}
        editId={card.id}
        initialAnswers={fromNationalAnswers(card.answers)}
        isChair
      />
    );
  }

  return <SmartForm mode="live" chapters={chapters} profile={profile} today={indiaToday()} isChair={chairOf.length > 0} />;
}
