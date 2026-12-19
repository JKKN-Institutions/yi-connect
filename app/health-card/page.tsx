import { HealthCardNotKnown, HealthCardSignIn } from "./sign-in";
import { SmartForm } from "./smart-form";
import { CARD_COLS, getHcAccess, hcDb, HC_TABLE, loadChapterOptions, loadProfile, type HcCardRow } from "@/lib/health-card-national/server";
import { fromNationalAnswers, indiaToday } from "@/lib/health-card-national/smart-form";

export const dynamic = "force-dynamic";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="hc-head">
        <div className="hc-head-row">
          <h1 className="hc-brand">
            <span className="hc-brand-mark" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            Yi Health Card
          </h1>
        </div>
      </header>
      <div className="hc-stripe" />
      <main className="hc-wrap">{children}</main>
    </>
  );
}

export default async function HealthCardPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const access = await getHcAccess();
  if (!access) {
    return (
      <Shell>
        <HealthCardSignIn />
        <p className="hc-muted">
          Want to see it first? <a className="hc-link" href="/health-card/demo">Try the demo</a>. Nothing is saved there.
        </p>
      </Shell>
    );
  }

  const { user, chairOf } = access;
  // Rule 1 (Director, 19 Dec 2026): only people Yi Connect already knows may file.
  if (access.chapters.length === 0) {
    return (
      <Shell>
        <HealthCardNotKnown email={user.email} />
      </Shell>
    );
  }

  const [chapters, profile] = await Promise.all([loadChapterOptions(), loadProfile(user)]);

  if (edit) {
    const { data } = /^[0-9a-f-]{36}$/i.test(edit)
      ? await hcDb().from(HC_TABLE).select(CARD_COLS).eq("id", edit).maybeSingle()
      : { data: null };
    const card = data as HcCardRow | null;
    if (!card || !chairOf.includes(card.chapter_label)) {
      return (
        <Shell>
          <section className="hc-notice" role="alert">
            <strong>You can&apos;t correct this card.</strong>
            <div>Only the Chair or Co-Chair of the card&apos;s chapter can correct it. If that is you, ask the national team to check your chapter role in Yi Connect.</div>
          </section>
          <p className="hc-page-foot">
            <a className="hc-btn hc-ghost hc-wide" href="/health-card">Back to the Health Card</a>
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
