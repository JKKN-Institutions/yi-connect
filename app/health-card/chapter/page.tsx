import { HealthCardNotKnown, HealthCardSignIn } from "../sign-in";
import { ChapterCardsView } from "./cards-view";
import { CARD_COLS, getHcAccess, hcDb, HC_TABLE, type HcCardRow } from "@/lib/health-card-national/server";

export const dynamic = "force-dynamic";
export const metadata = { title: { absolute: "Chapter Health Cards" } };

/** The Chapter Chair / Co-Chair's list: every card for their chapter, with Correct and Remove. */
export default async function ChapterCardsPage() {
  const access = await getHcAccess();
  const user = access?.user ?? null;
  const chairOf = access?.chairOf ?? [];
  let cards: HcCardRow[] = [];
  if (chairOf.length) {
    const { data } = await hcDb().from(HC_TABLE).select(CARD_COLS).in("chapter_label", chairOf).order("activity_date", { ascending: false }).limit(300);
    cards = (data ?? []) as HcCardRow[];
  }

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
            Chapter Health Cards
          </h1>
        </div>
      </header>
      <div className="hc-stripe" />
      <main className="hc-wrap">
        {!user ? (
          <HealthCardSignIn />
        ) : access && access.chapters.length === 0 ? (
          <HealthCardNotKnown email={user.email} />
        ) : chairOf.length === 0 ? (
          <>
            <section className="hc-notice" role="alert">
              <strong>This list is for Chapter Chairs and Co-Chairs.</strong>
              <div>Your login has no Chair or Co-Chair role in Yi Connect. If you are one, ask the national team to add your role. You can still file cards.</div>
            </section>
            <p className="hc-page-foot">
              <a className="hc-btn hc-primary hc-wide" href="/health-card">
                File a card
              </a>
            </p>
          </>
        ) : (
          <ChapterCardsView cards={cards} chairOf={chairOf} />
        )}
      </main>
    </>
  );
}
