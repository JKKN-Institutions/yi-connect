/**
 * Three "please explain" checks on a Health Card (Director, 19 Dec 2026). They are
 * WARNINGS: they never stop a card from being filed. Each asks the person to explain;
 * the card stores which checks fired and what the person wrote.
 *
 *  1. big_number  A people count of 1,000+, or 10x the typical count for the vertical:
 *                 how was it counted? Reach and MoU strength go in their own boxes,
 *                 and a link to the specific post or photo is asked for.
 *  2. repeat      Same chapter + date + description already filed, the same school /
 *                 college / village on the same date, the same post / photo link
 *                 already used on another date, or a description that is word for
 *                 word the same as the chapter's card of another date (a copied card).
 *                 Newsletters and other recurring media: new readers or the same readers?
 *  3. wrong_box   Members over 300, Thalir or YUVA students over 2,000 in one card
 *                 (unless several schools / colleges are named), or a count 5x or more
 *                 a headcount written in the description.
 *
 * Pure: used by the form, the save route and the tests.
 */
import { isBlank, visibleQuestions, type Answers } from "./smart-form";

export type CountMethod = "headcount" | "registrations" | "reach" | "mou" | "estimate";
export const COUNT_METHODS: ReadonlyArray<{ key: CountMethod; label: string }> = [
  { key: "headcount", label: "Headcount: people counted in the room or on the ground" },
  { key: "registrations", label: "Registrations or attendance sheet" },
  { key: "reach", label: "Reach: views, listeners, readers, billboard" },
  { key: "mou", label: "MoU strength: total students of the partner institution" },
  { key: "estimate", label: "Estimate" },
];

/** What the person adds beyond National's questions. Stored on the card, not in National's answers. */
export type CardExtras = {
  count_method?: CountMethod | null;
  reach_count?: string | null;
  mou_strength?: string | null;
  readers?: "new" | "same" | null;
  /** Explanation per check id. */
  notes?: Partial<Record<CheckId, string>>;
};

export type CheckId = "big_number" | "repeat" | "wrong_box";

export type Warning = {
  id: CheckId;
  /** National question number the warning sits under in the form. */
  anchor: number;
  text: string;
};

/** Earlier cards that look the same (from the server). */
export type RepeatHit = {
  /** description = same date + words; place = same school/college/village + date; link = reused post or photo; copied = same words, another date. */
  kind: "description" | "place" | "link" | "copied";
  name: string;
  date: string;
  /** The school, college or village named on both cards (kind "place"). */
  place?: string;
};

/** Questions that count people (National's numbers). */
export const PEOPLE_COUNT_QUESTIONS = [26, 27, 28, 44, 45, 49, 50, 51, 54, 71, 77] as const;
const MEMBER_QUESTIONS = [26, 49, 50, 71];
const THALIR_QUESTIONS = [27, 45, 54];
const YUVA_QUESTIONS = [28];
const DESCRIPTION_QUESTIONS = [25, 78];
export const LINK_QUESTIONS = [31, 32] as const;

/**
 * Typical (median) people per activity, by vertical, from National's 2026 Health Card
 * export (10,305 activities). Verticals not in that table use DEFAULT_TYPICAL.
 */
export const TYPICAL_PEOPLE: Readonly<Record<string, number>> = {
  Accessibility: 42,
  "Climate Change": 60,
  Entrepreneurship: 52,
  Health: 75,
  Innovation: 50,
  Learning: 50,
  Masoom: 58,
  "Road Safety": 100,
  Sports: 30,
  YUVA: 100,
};
export const DEFAULT_TYPICAL = 60;
export const BIG_ABSOLUTE = 1000;
export const BIG_TIMES_TYPICAL = 10;

const num = (v: string | undefined) => (v && /^\d+$/.test(v.trim()) ? Number(v.trim()) : 0);
const verticalName = (a: Answers) => (a["10"] ?? "").replace(/\s+/g, " ").trim();

/** The visible people counts on this card. */
export function peopleCounts(a: Answers): Array<{ no: number; n: number }> {
  const shown = new Set(visibleQuestions(a));
  return PEOPLE_COUNT_QUESTIONS.filter((no) => shown.has(no)).map((no) => ({ no, n: num(a[String(no)]) }));
}

export function description(a: Answers): string {
  return DESCRIPTION_QUESTIONS.map((n) => a[String(n)] ?? "").join(" ").trim();
}

/** Same description, ignoring case, spaces and punctuation. */
export const normDescription = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]+/g, " ").trim();

/** A Drive / OneDrive FOLDER link is shared on purpose across activities: never a repeat. */
export function isFolderLink(url: string): boolean {
  return /drive\.google\.com\/drive\/(u\/\d+\/)?folders|1drv\.ms\/f\/|onedrive\.live\.com\/.*(\?|&)id=|sharepoint\.com\/.*\/Forms\/AllItems|:f:\//i.test(url);
}

/** Links on this card worth checking for reuse (specific posts or photos, not folders). */
export function specificLinks(a: Answers): string[] {
  return LINK_QUESTIONS.map((n) => (a[String(n)] ?? "").trim())
    .filter((u) => /^https?:\/\//i.test(u) && !isFolderLink(u))
    .map((u) => u.replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase());
}

/** Questions that name the school, college or village the activity was held at. */
export const PLACE_QUESTIONS = [34, 73, 35, 72, 36, 60, 74] as const;
const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]+/g, " ").trim();
/** The schools, colleges and villages named on a card (as typed), those on its path only. */
export function placesNamed(a: Answers): string[] {
  const shown = new Set(visibleQuestions(a));
  return PLACE_QUESTIONS.filter((n) => shown.has(n)).map((n) => (a[String(n)] ?? "").replace(/\s+/g, " ").trim()).filter((v) => normName(v).length > 2);
}
/** A copied description shorter than this is not worth a note ("session", "meeting"). */
export const COPIED_MIN_CHARS = 20;

/** An earlier card, as far as the repeat check needs it. */
export type EarlierCard = { answers: Answers; name: string; date: string };

/**
 * Which earlier cards look like this one (same chapter, except a reused link: any chapter). Pure: the server gives it
 * the chapter's cards; the demo gives it the cards filed on this phone. Strongest first.
 */
export function repeatHits(a: Answers, earlier: ReadonlyArray<EarlierCard>): RepeatHit[] {
  const chapter = a["6"] ?? "", date = a["5"] ?? "";
  if (!chapter) return [];
  const desc = normDescription(description(a));
  const links = specificLinks(a);
  const places = placesNamed(a);
  const hits: RepeatHit[] = [];
  for (const c of earlier) {
    const sameChapter = (c.answers["6"] ?? "") === chapter;
    const sameDate = !!date && c.date === date;
    const theirDesc = normDescription(description(c.answers));
    if (sameChapter && sameDate && desc && theirDesc === desc) {
      hits.push({ kind: "description", name: c.name, date: c.date });
      continue;
    }
    if (sameChapter && sameDate && places.length) {
      const theirs = placesNamed(c.answers).map(normName);
      const place = places.find((x) => theirs.includes(normName(x)));
      if (place) {
        hits.push({ kind: "place", name: c.name, date: c.date, place });
        continue;
      }
    }
    if (!sameDate && links.length && specificLinks(c.answers).some((l) => links.includes(l))) {
      hits.push({ kind: "link", name: c.name, date: c.date });
      continue;
    }
    if (sameChapter && !sameDate && desc.length >= COPIED_MIN_CHARS && theirDesc === desc) hits.push({ kind: "copied", name: c.name, date: c.date });
  }
  const rank = { description: 0, place: 1, link: 2, copied: 3 } as const;
  return hits.sort((x, y) => rank[x.kind] - rank[y.kind] || (x.date < y.date ? 1 : -1));
}

/** "12 Dec" from "2026-12-12". */
export function shortDay(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  return `${Number(m[3])} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1] ?? ""}`.trim();
}

const RECURRING = /\b(news ?letter|weekly|monthly|fortnightly|magazine|bulletin|edition|issue|e-?mailer|digest|radio|podcast|column)\b/i;
export const looksRecurring = (a: Answers) => RECURRING.test(description(a));

/** Headcounts written in the description ("145 students"), ignoring years and class numbers. */
export function describedHeadcounts(text: string): number[] {
  const out: number[] = [];
  const re = /(\d[\d,]*)\s*\+?\s*(?:yi\s+)?(students?|people|persons?|members?|participants?|attendees?|children|kids|teachers?|parents?|villagers?|women|men|youth|farmers?|beneficiaries|volunteers?|learners?|delegates?|guests?)\b/gi;
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, (m.index ?? 0) - 8), m.index ?? 0).toLowerCase();
    if (/(grade|class|std|standard)\s*$/.test(before)) continue;
    const n = Number(m[1].replace(/,/g, ""));
    if (n > 0 && !(n >= 1900 && n <= 2100)) out.push(n);
  }
  return out;
}

/** Several schools / colleges named on the card or counted in the description. */
export function severalInstitutions(a: Answers): boolean {
  const names = [34, 35, 59, 72, 73].map((n) => a[String(n)] ?? "").join(",");
  if (names.split(/,|;|\band\b|&|\n/i).filter((s) => s.trim().length > 2).length >= 2) return true;
  return /\b(\d{1,4}|two|three|four|five|six|seven|eight|nine|ten|several|multiple|many)\s+(schools|colleges|institutions|campuses)\b/i.test(description(a));
}

/** The warnings for this card. `repeats` comes from the server (empty when offline). */
export function qualityChecks(a: Answers, extras: CardExtras = {}, repeats: RepeatHit[] = []): Warning[] {
  const out: Warning[] = [];
  const counts = peopleCounts(a);
  const biggest = counts.reduce((m, c) => (c.n > m.n ? c : m), { no: 0, n: 0 });
  const typical = TYPICAL_PEOPLE[verticalName(a)] ?? DEFAULT_TYPICAL;

  // 1. big number
  if (biggest.n >= BIG_ABSOLUTE || (biggest.n > 0 && biggest.n >= BIG_TIMES_TYPICAL * typical)) {
    const asks: string[] = [];
    if (!extras.count_method) asks.push("how was it counted?");
    if (extras.count_method === "reach" && isBlank(extras.reach_count ?? "")) asks.push("put the reach number in the reach box, and only people who took part in the people box");
    if (extras.count_method === "mou" && isBlank(extras.mou_strength ?? "")) asks.push("put the institution's total strength in the MoU box, and only people who took part in the people box");
    if (specificLinks(a).length === 0) asks.push("add the link to the specific post or photo");
    out.push({
      id: "big_number",
      anchor: biggest.no,
      text: `${biggest.n.toLocaleString("en-IN")} is a big number (a typical ${verticalName(a) || "activity"} card has about ${typical}). Please explain${asks.length ? ": " + asks.join("; ") : "."}`,
    });
  }

  // 2. repeat
  if (repeats.length) {
    const r = repeats[0];
    const descAnchor = DESCRIPTION_QUESTIONS.find((n) => !isBlank(a[String(n)])) ?? 25;
    const readers = looksRecurring(a) && !extras.readers ? " For a newsletter or other repeat media: new readers or the same readers?" : "";
    if (r.kind === "copied") {
      // a card copied from an earlier one: the same words on another date
      const shown = new Set(visibleQuestions(a));
      const where = [34, 73].some((n) => shown.has(n)) ? "at this school" : [35, 72].some((n) => shown.has(n)) ? "at this college" : [36, 60, 74].some((n) => shown.has(n)) ? "in this village" : "this time";
      out.push({
        id: "repeat",
        anchor: descAnchor,
        text: `This is word-for-word the same as the ${shortDay(r.date)} card (filed by ${r.name}). Please say what happened ${where}.${readers}`,
      });
    } else {
      const what =
        r.kind === "link" ? "This post or photo link was used before" : r.kind === "place" ? `${r.place ?? "This place"} already has a card for this date` : "Same chapter, date and description";
      const placeAnchor = PLACE_QUESTIONS.find((n) => visibleQuestions(a).includes(n) && !isBlank(a[String(n)]));
      out.push({
        id: "repeat",
        anchor: r.kind === "link" ? (specificLinks(a).length && !isBlank(a["31"]) ? 31 : 32) : r.kind === "place" ? placeAnchor ?? descAnchor : descAnchor,
        text: `Filed already? ${what} (by ${r.name} on ${r.date}). If this is a different activity, say so and go on.${readers}`,
      });
    }
  }

  // 3. wrong box
  const sum = (qs: number[]) => counts.filter((c) => qs.includes(c.no)).reduce((s, c) => s + c.n, 0);
  const wrong: string[] = [];
  const members = sum(MEMBER_QUESTIONS);
  if (members > 300) wrong.push(`${members.toLocaleString("en-IN")} members in one activity is more than most chapters have; is this the right box?`);
  const several = severalInstitutions(a);
  const thalir = sum(THALIR_QUESTIONS), yuva = sum(YUVA_QUESTIONS);
  if (thalir > 2000 && !several) wrong.push(`${thalir.toLocaleString("en-IN")} school students from one school is unusual; name the schools, or check the box`);
  if (yuva > 2000 && !several) wrong.push(`${yuva.toLocaleString("en-IN")} college students from one college is unusual; name the colleges, or check the box`);
  const described = describedHeadcounts(description(a));
  if (described.length && biggest.n >= 200) {
    const said = Math.max(...described);
    if (biggest.n >= 5 * said) wrong.push(`the description says ${said.toLocaleString("en-IN")}, but the card says ${biggest.n.toLocaleString("en-IN")}`);
  }
  if (wrong.length) {
    out.push({ id: "wrong_box", anchor: biggest.no || 25, text: `Please check: ${wrong.join("; ")}. Please explain.` });
  }
  return out;
}

/** Clean the extras sent from a phone. */
export function cleanExtras(raw: unknown): CardExtras {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const method = COUNT_METHODS.some((m) => m.key === r.count_method) ? (r.count_method as CountMethod) : null;
  const n = (v: unknown) => (typeof v === "string" && /^\d{1,9}$/.test(v.trim()) ? v.trim() : null);
  const notes: Partial<Record<CheckId, string>> = {};
  if (r.notes && typeof r.notes === "object") {
    for (const id of ["big_number", "repeat", "wrong_box"] as CheckId[]) {
      const t = (r.notes as Record<string, unknown>)[id];
      if (typeof t === "string" && t.trim()) notes[id] = t.trim().slice(0, 1000);
    }
  }
  return {
    count_method: method,
    reach_count: n(r.reach_count),
    mou_strength: n(r.mou_strength),
    readers: r.readers === "new" || r.readers === "same" ? r.readers : null,
    notes,
  };
}
