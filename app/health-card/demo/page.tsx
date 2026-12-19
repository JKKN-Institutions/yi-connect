import { SmartForm } from "../smart-form";
import { ChapterCardsView } from "../chapter/cards-view";
import { loadChapterOptions, type HcCardRow } from "@/lib/health-card-national/server";
import { indiaToday, nationalQuestion, toNationalAnswers, type Answers } from "@/lib/health-card-national/smart-form";

export const dynamic = "force-dynamic";
export const metadata = { title: { absolute: "Yi Chapter Health Card · demo" } };

const pick = (no: number, words: string) => nationalQuestion(no).choices.find((c) => c.trim() === words)!;
const daysAgo = (today: string, n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** Made-up cards for the demo of the Chair's page. Nothing here is read from or written to the database. */
function madeUpCards(today: string): HcCardRow[] {
  const card = (i: number, name: string, ago: number, filedAfterHours: number, answers: Answers, more: Partial<HcCardRow> = {}): HcCardRow => {
    const date = daysAgo(today, ago);
    return {
      id: `demo-${i}`,
      client_id: `demo-${i}`,
      filer_name: `${name} (made-up)`,
      filer_email: "demo.member@example.com",
      chapter_label: "Erode",
      activity_date: date,
      vertical: answers[10] ?? "",
      answers: toNationalAnswers({ 1: name, 2: pick(2, "Chapter Vertical Head"), 4: "demo.member@example.com", 5: date, 6: "Erode", ...answers }),
      filed_at: new Date(Date.parse(`${date}T23:59:59+05:30`) + filedAfterHours * 3600_000).toISOString(),
      corrected_at: null,
      correction_count: 0,
      is_removed: false,
      removed_reason: null,
      ...more,
    };
  };
  return [
    card(1, "Priya", 1, -6, { 10: pick(10, "Health"), 69: nationalQuestion(69).choices[0] }),
    card(2, "Karthik", 3, 20, { 10: pick(10, "Road Safety"), 66: nationalQuestion(66).choices[0] }, { correction_count: 1 }),
    card(3, "Meena", 6, 90, { 10: pick(10, "Climate Change"), 67: nationalQuestion(67).choices[0] }),
    card(4, "Arun", 8, 10, { 10: pick(10, "Thalir"), 39: pick(39, "Acquisitions") }),
    card(5, "Priya", 8, 12, { 10: pick(10, "Thalir"), 39: pick(39, "Acquisitions") }, { is_removed: true, removed_reason: "Filed twice" }),
    card(6, "Divya", 12, 30, { 10: pick(10, "Masoom"), 62: nationalQuestion(62).choices[0] }),
  ];
}

/**
 * Open demo: anyone with the link, made-up person, nothing saved or sent.
 * The form runs exactly as in real use, except that "file" stays on this phone.
 * One made-up card (Erode · Health · today) is "already filed" so the duplicate warning can be seen.
 * /health-card/demo?view=chair shows the Chair's page with made-up cards; its buttons change nothing.
 */
export default async function HealthCardDemoPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const today = indiaToday();
  const { view } = await searchParams;
  if (view === "chair") {
    return (
      <>
        <div className="hc-demo">Demo. Made-up cards. The buttons here change nothing.</div>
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
          <ChapterCardsView cards={madeUpCards(today)} chairOf={["Erode"]} demo />
        </main>
      </>
    );
  }
  const chapters = await loadChapterOptions();
  const health = nationalQuestion(10).choices.find((c) => c.trim() === "Health")!;
  return (
    <SmartForm
      mode="demo"
      chapters={chapters}
      profile={{ name: "Demo Member", role: "Chapter Vertical Head", email: "demo.member@example.com", chapterLabel: "Erode" }}
      today={today}
      demoFiled={{ chapter: "Erode", date: today, vertical: health, name: "Priya (made-up)" }}
      demoCards={[
        {
          date: daysAgo(today, 12),
          answers: { 5: daysAgo(today, 12), 6: "Erode", 9: "Erode Government Hospital (made-up)", 10: health, 69: nationalQuestion(69).choices[0], 70: pick(70, "Action"), 12: pick(12, "Membership") },
        },
        {
          date: daysAgo(today, 20),
          answers: { 5: daysAgo(today, 20), 6: "Erode", 9: "Rotary Club of Erode (made-up)", 10: pick(10, "Masoom"), 62: nationalQuestion(62).choices[2], 70: pick(70, "Awareness"), 12: pick(12, "Thalir"), 73: "Government Higher Secondary School, Bhavani (made-up)" },
        },
      ]}
      demoEvents={[{ id: "demo-event", kind: "event", title: "Members' wellness evening (made-up)", date: today, venue: "Erode", verticalName: null, category: "social", checkedIn: 18 }]}
    />
  );
}
