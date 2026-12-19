/**
 * Faster filing from what we already hold (Director, 19 Dec 2026). Nothing here writes a
 * card for anyone: every value is a copy or a suggestion the filer taps to accept, and can
 * change. No AI text. Date, counts and the description are never copied.
 *
 *  1. "File like last time": the chapter's previous card of the same vertical, copied for the
 *     answers that rarely change (partner, school / college / rural pocket, who took part,
 *     activity type, CMP).
 *  2. Chapter memory: names the chapter has typed before (partners, schools, colleges, rural
 *     pockets, chief guests), offered as tap-to-fill chips.
 *  3. Yi Connect: an event or planned activity Yi Connect already has for the chapter near
 *     the date. Picking it fills the date and, where it can be told, the vertical; the member
 *     count from check-in is offered as a chip marked "from check-in".
 *  4. This phone remembers the filer's own details and last vertical.
 *
 * Pure module (no server or browser APIs): the form, the read-only route and the tests use it.
 * It only reads smart-form.ts; the form's mapping and checks are untouched.
 */
import { isBlank, visibleQuestions, type Answers } from "./smart-form";

/** Answers "File like last time" copies. Never: 5 (date), any count, 25/78 (description), links, MOU, honorary. */
// The school, college or village is NOT copied (a team visits a different one each week):
// the chapter's past ones are offered as tap chips instead (chipsFor).
export const COPY_QUESTIONS: readonly number[] = [9, 10, 12, 55, 29, 39, 57, 62, 63, 64, 65, 66, 67, 68, 69, 75, 70, 76];
const COPY = new Set(COPY_QUESTIONS);

/** Filler people typed into National's old form for "nothing". Never offered back. */
const NOTHING = /^(na|n\/a|nil|none|no|not applicable|0|-+|\.+)$/i;
const clean = (v: string | undefined | null) => (v ?? "").replace(/\s+/g, " ").trim();
const worthKeeping = (v: string | undefined | null) => clean(v).length > 1 && !NOTHING.test(clean(v));

/** The part of a card that "File like last time" may copy. */
export function stableAnswers(a: Answers): Answers {
  const out: Answers = {};
  for (const no of COPY_QUESTIONS) {
    const v = a[String(no)];
    if (!isBlank(v) && (no !== 9 || worthKeeping(v))) out[String(no)] = v!;
  }
  return out;
}

/**
 * `base` (the filer's details and the date) plus the copied answers from `prev`, following
 * National's own "go to" rules: an answer is copied only if its question is on the path.
 */
export function likeLastTime(prev: Answers, base: Answers): Answers {
  const from = stableAnswers(prev);
  const out: Answers = { ...base };
  for (let guard = 0; guard < 40; guard++) {
    let changed = false;
    for (const no of visibleQuestions(out)) {
      const k = String(no);
      if (COPY.has(no) && isBlank(out[k]) && from[k] !== undefined) {
        out[k] = from[k];
        changed = true;
      }
    }
    if (!changed) break;
  }
  return out;
}

/** Newest card per vertical (key = National's exact vertical string), copy-able answers only. */
export function lastByVertical(cards: ReadonlyArray<{ answers: Answers; date: string }>): Record<string, { answers: Answers; date: string }> {
  const out: Record<string, { answers: Answers; date: string }> = {};
  for (const c of cards) {
    const v = c.answers["10"];
    if (isBlank(v)) continue;
    if (!out[v!] || c.date > out[v!].date) out[v!] = { answers: stableAnswers(c.answers), date: c.date };
  }
  return out;
}

export type Memory = {
  partners: string[];
  schools: string[];
  colleges: string[];
  rural: string[];
  guests: Array<{ name: string; designation: string }>;
};
export const EMPTY_MEMORY: Memory = { partners: [], schools: [], colleges: [], rural: [], guests: [] };

const BUCKET: Readonly<Record<number, "partners" | "schools" | "colleges" | "rural">> = {
  9: "partners",
  34: "schools",
  73: "schools",
  35: "colleges",
  72: "colleges",
  36: "rural",
  60: "rural",
  74: "rural",
};

/** Names this chapter has used before: most used first, then most recent; one spelling per name. */
export function chapterMemory(cards: ReadonlyArray<{ answers: Answers; date: string }>, max = 6): Memory {
  const tally: Record<string, Map<string, { text: string; n: number; last: string }>> = { partners: new Map(), schools: new Map(), colleges: new Map(), rural: new Map() };
  const guests = new Map<string, { name: string; designation: string; n: number; last: string }>();
  for (const c of cards) {
    for (const [no, bucket] of Object.entries(BUCKET)) {
      const v = c.answers[no];
      if (!worthKeeping(v)) continue;
      const key = clean(v).toLowerCase();
      const hit = tally[bucket].get(key);
      if (hit) {
        hit.n++;
        if (c.date > hit.last) hit.last = c.date;
      } else tally[bucket].set(key, { text: clean(v), n: 1, last: c.date });
    }
    if (worthKeeping(c.answers["47"])) {
      const key = clean(c.answers["47"]).toLowerCase();
      const designation = worthKeeping(c.answers["48"]) ? clean(c.answers["48"]) : "";
      const hit = guests.get(key);
      if (hit) {
        hit.n++;
        if (c.date > hit.last) hit.last = c.date;
        if (!hit.designation) hit.designation = designation;
      } else guests.set(key, { name: clean(c.answers["47"]), designation, n: 1, last: c.date });
    }
  }
  const top = <T extends { n: number; last: string }>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1)).slice(0, max);
  return {
    partners: top(tally.partners).map((x) => x.text),
    schools: top(tally.schools).map((x) => x.text),
    colleges: top(tally.colleges).map((x) => x.text),
    rural: top(tally.rural).map((x) => x.text),
    guests: top(guests).map(({ name, designation }) => ({ name, designation })),
  };
}

/** Tap-to-fill names for a question (empty for questions with no memory). */
export function chipsFor(no: number, m: Memory): string[] {
  if (no === 47) return m.guests.map((g) => g.name);
  const bucket = BUCKET[no];
  return bucket ? m[bucket] : [];
}

/** The designation last typed for this chief guest, to fill question 48 with the name. */
export function designationFor(name: string, m: Memory): string {
  return m.guests.find((g) => g.name.toLowerCase() === clean(name).toLowerCase())?.designation ?? "";
}

/** An event or planned activity Yi Connect already holds for the chapter. */
export type YiEvent = {
  id: string;
  kind: "event" | "planned";
  title: string;
  /** India date, YYYY-MM-DD. */
  date: string;
  venue: string | null;
  /** Yi Connect's vertical name where it has one (planned activities). */
  verticalName: string | null;
  category: string | null;
  /** Members checked in at the event, where Yi Connect has check-ins. */
  checkedIn: number | null;
};

const squash = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, "");
/** Words in a title that point to a vertical when Yi Connect has no vertical on the event. */
const TITLE_HINTS: ReadonlyArray<[RegExp, string]> = [
  [/masoom|pocso|child safety/i, "masoom"],
  [/road safety|helmet|chota cop|farishtey/i, "roadsafety"],
  [/climate|sapling|tree plant|afforest|e-?waste|water bod/i, "climatechange"],
  [/accessib/i, "accessibility"],
  [/entrepreneur/i, "entrepreneurship"],
  [/innovation/i, "innovation"],
  [/health|wellness|blood donat|fit india|anti-?drug|tobacco/i, "health"],
  [/yuva/i, "yuva"],
  [/thalir|young indians parliament|\byip\b/i, "thalir"],
  [/learning/i, "learning"],
];

/** National's exact vertical choice for this event, or null when it cannot be told. Never a guess beyond the name. */
export function verticalChoiceFor(ev: Pick<YiEvent, "title" | "verticalName" | "category">, choices: readonly string[]): string | null {
  const byKey = new Map(choices.map((c) => [squash(c), c]));
  if (ev.verticalName) {
    const hit = byKey.get(squash(ev.verticalName));
    if (hit) return hit;
  }
  for (const [re, key] of TITLE_HINTS) if (re.test(ev.title) && byKey.has(key)) return byKey.get(key)!;
  if (ev.category === "sports" && byKey.has("sports")) return byKey.get("sports")!;
  return null;
}

/** Picking a Yi Connect event: its date (never a future one), and the vertical when it can be told. */
export function eventToAnswers(ev: YiEvent, base: Answers, verticalChoices: readonly string[], today: string): Answers {
  const out: Answers = { ...base };
  if (/^\d{4}-\d{2}-\d{2}$/.test(ev.date) && ev.date <= today) out["5"] = ev.date;
  const vertical = verticalChoiceFor(ev, verticalChoices);
  if (vertical) out["10"] = vertical;
  return out;
}

/** Where a check-in count goes: the member-count question on this card's path, if it is still blank. */
export function checkInTarget(a: Answers): number | null {
  const shown = visibleQuestions(a);
  for (const no of [26, 71, 49]) if (shown.includes(no) && isBlank(a[String(no)])) return no;
  return null;
}

/** Everything the form is offered for one chapter. */
export type Prefill = { last: Record<string, { answers: Answers; date: string }>; memory: Memory; events: YiEvent[] };
export const EMPTY_PREFILL: Prefill = { last: {}, memory: EMPTY_MEMORY, events: [] };

export function buildPrefill(cards: ReadonlyArray<{ answers: Answers; date: string }>, events: YiEvent[] = []): Prefill {
  return { last: lastByVertical(cards), memory: chapterMemory(cards), events };
}

// ── this phone's memory of the filer (their own details and last vertical) ──
type Store = Pick<Storage, "getItem" | "setItem">;
export type PhoneLast = { vertical?: string; me?: Answers };
export const ME_QUESTIONS: readonly number[] = [1, 2, 6, 7];
export const phoneLastKey = (mode: "live" | "demo") => `yi-hc-${mode}-last-v1`;

export function readLast(store: Store, key: string): PhoneLast {
  try {
    const v = JSON.parse(store.getItem(key) ?? "{}");
    if (!v || typeof v !== "object") return {};
    const me: Answers = {};
    if (v.me && typeof v.me === "object") for (const no of ME_QUESTIONS) if (typeof v.me[no] === "string") me[String(no)] = v.me[no];
    return { vertical: typeof v.vertical === "string" ? v.vertical : undefined, me };
  } catch {
    return {};
  }
}

export function writeLast(store: Store, key: string, a: Answers) {
  const me: Answers = {};
  for (const no of ME_QUESTIONS) if (!isBlank(a[String(no)])) me[String(no)] = a[String(no)];
  try {
    store.setItem(key, JSON.stringify({ vertical: a["10"], me }));
  } catch {
    /* storage full or blocked: the form still works */
  }
}

/** Fill the filer's blank details from the phone's memory. What the server knows always wins. */
export function withRemembered(a: Answers, last: PhoneLast): Answers {
  const out: Answers = { ...a };
  for (const no of ME_QUESTIONS) if (isBlank(out[String(no)]) && !isBlank(last.me?.[String(no)])) out[String(no)] = last.me![String(no)];
  return out;
}
