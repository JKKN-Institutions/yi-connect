import { HealthCardSignIn } from "../sign-in";
import { RemoveButton } from "./remove-button";
import { CARD_COLS, chairChapterLabels, getHcUser, hcDb, HC_TABLE, type HcCardRow } from "@/lib/health-card-national/server";
import { cardTitle, choiceText, fromNationalAnswers } from "@/lib/health-card-national/smart-form";

export const dynamic = "force-dynamic";
export const metadata = { title: { absolute: "Chapter Health Cards" } };

const hoursBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 3600_000;

/** The Chapter Chair / Co-Chair's list: every card for their chapter, with Correct and Remove. */
export default async function ChapterCardsPage() {
  const user = await getHcUser();
  const chairOf = user ? await chairChapterLabels() : [];
  let cards: HcCardRow[] = [];
  if (chairOf.length) {
    const { data } = await hcDb().from(HC_TABLE).select(CARD_COLS).in("chapter_label", chairOf).order("activity_date", { ascending: false }).limit(300);
    cards = (data ?? []) as HcCardRow[];
  }
  const live = cards.filter((c) => !c.is_removed);
  const in48 = live.filter((c) => hoursBetween(`${c.activity_date}T23:59:59+05:30`, c.filed_at) <= 48).length;

  return (
    <>
      <header className="hc-top">
        <h1>Chapter Health Cards</h1>
        <p>{chairOf.length ? chairOf.map(choiceText).join(", ") : "For Chapter Chairs and Co-Chairs"}</p>
      </header>
      <div className="hc-stripe" />
      <main className="hc-wrap">
        {!user ? (
          <HealthCardSignIn />
        ) : chairOf.length === 0 ? (
          <section className="hc-unsent" role="alert">
            <strong>This list is for Chapter Chairs and Co-Chairs.</strong>
            <div>Your login has no Chair or Co-Chair role in Yi Connect. If you are one, ask the national team to add your role. You can still file cards.</div>
          </section>
        ) : (
          <>
            <section className="hc-card">
              <strong style={{ color: "#000066" }}>{live.length} cards count</strong>
              <div className="hc-muted">
                {live.length ? `${in48} of ${live.length} filed within 48 hours of the activity.` : "No cards yet."} {cards.length - live.length > 0 && `${cards.length - live.length} removed.`}
              </div>
            </section>
            <section className="hc-card">
              <ul className="hc-list">
                {cards.map((c) => {
                  const a = fromNationalAnswers(c.answers);
                  return (
                    <li key={c.id} style={c.is_removed ? { opacity: 0.6 } : undefined}>
                      <div style={{ fontWeight: 700 }}>{choiceText(cardTitle(a))}</div>
                      <div className="hc-muted">
                        {c.activity_date} · filed by {c.filer_name}
                        {c.correction_count > 0 && ` · corrected ${c.correction_count}×`}
                      </div>
                      {c.is_removed ? (
                        <div>
                          <span className="hc-chip" style={{ background: "#fdecec", color: "#c0262d" }}>Removed</span>{" "}
                          <span className="hc-muted">{c.removed_reason}</span> <RemoveButton id={c.id} restore />
                        </div>
                      ) : (
                        <div style={{ display: "flex", gap: ".6rem", marginTop: ".5rem" }}>
                          <a className="hc-btn hc-ghost" href={`/health-card?edit=${c.id}`}>Correct</a>
                          <RemoveButton id={c.id} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
            <p style={{ marginTop: "1rem" }}>
              <a className="hc-link" href="/health-card">File a card</a>
            </p>
          </>
        )}
      </main>
    </>
  );
}
