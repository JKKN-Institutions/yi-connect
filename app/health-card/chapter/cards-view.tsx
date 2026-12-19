import { RemoveButton } from "./remove-button";
import type { HcCardRow } from "@/lib/health-card-national/server";
import { cardTitle, choiceText, fromNationalAnswers } from "@/lib/health-card-national/smart-form";

const hoursBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 3600_000;
const within48 = (c: HcCardRow) => hoursBetween(`${c.activity_date}T23:59:59+05:30`, c.filed_at) <= 48;
const fmtDay = (ymd: string) => {
  const t = Date.parse(`${ymd}T00:00:00Z`);
  return Number.isNaN(t) ? ymd : new Date(t).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};

/**
 * The Chair's list, as a view only: the page loads the cards, this draws them.
 * `demo` is for /health-card/demo?view=chair: made-up cards, and the buttons change nothing.
 */
export function ChapterCardsView({ cards, chairOf, demo = false }: { cards: HcCardRow[]; chairOf: string[]; demo?: boolean }) {
  const live = cards.filter((c) => !c.is_removed);
  const in48 = live.filter(within48).length;
  const removed = cards.length - live.length;
  const home = demo ? "/health-card/demo" : "/health-card";

  return (
    <>
      <h2 className="hc-page-title">{chairOf.map(choiceText).join(", ")}</h2>
      <section className="hc-score" data-testid="score">
        {live.length ? (
          <>
            <div className="hc-score-num">
              {in48} <small>of {live.length}</small>
            </div>
            <p className="hc-score-label">cards filed within 48 hours of the activity</p>
            <div className="hc-meter" aria-hidden>
              <i style={{ width: `${Math.round((in48 / live.length) * 100)}%` }} />
            </div>
            <p className="hc-score-more">
              {live.length === 1 ? "1 card counts" : `${live.length} cards count`} for the chapter{removed > 0 && `, ${removed} removed`}.
            </p>
          </>
        ) : (
          <>
            <div className="hc-score-num">0</div>
            <p className="hc-score-label">No cards yet</p>
            <p className="hc-score-more">The first card your chapter files will show here.{removed > 0 && ` ${removed} removed.`}</p>
          </>
        )}
      </section>

      <ul className="hc-list">
        {cards.map((c) => {
          const a = fromNationalAnswers(c.answers);
          return (
            <li key={c.id} className={c.is_removed ? "hc-removed" : undefined}>
              <div className="hc-item-title">{choiceText(cardTitle(a))}</div>
              <div className="hc-item-meta">
                {fmtDay(c.activity_date)}, filed by {c.filer_name}
              </div>
              <div className="hc-item-flags">
                {c.is_removed ? (
                  <span className="hc-chip hc-chip-out">Removed: {c.removed_reason}</span>
                ) : within48(c) ? (
                  <span className="hc-chip hc-chip-ok">Within 48 hours</span>
                ) : (
                  <span className="hc-chip">Filed after 48 hours</span>
                )}
                {c.correction_count > 0 && <span className="hc-chip">Corrected {c.correction_count === 1 ? "once" : `${c.correction_count} times`}</span>}
              </div>
              {c.is_removed ? (
                <div className="hc-item-actions">
                  <RemoveButton id={c.id} restore demo={demo} />
                </div>
              ) : (
                <RemoveButton id={c.id} demo={demo} correctHref={demo ? home : `/health-card?edit=${c.id}`} />
              )}
            </li>
          );
        })}
      </ul>

      <p className="hc-page-foot">
        <a className="hc-btn hc-primary hc-wide" href={home}>
          File a card
        </a>
      </p>
    </>
  );
}
