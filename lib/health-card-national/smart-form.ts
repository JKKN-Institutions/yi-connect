/**
 * The short Health Card: National's own 78-question form, walked with National's own
 * "go to" rules, so a person sees only the questions National would show them for the
 * vertical and activity they pick. No "write NA / 0" filler is typed by anyone: blanks
 * are turned into National's filler only when a card is exported (toNationalAnswers).
 *
 * Pure module (no server or browser APIs): the form, the save API and the tests all use it.
 *
 * Where we differ from National's form, on purpose (each is listed in the PR):
 *  - 2/3 and 7/8 are National's "matrix" pairs (one choice each): one input fills both.
 *  - Stakeholder is asked in 12, 55 and 61: one input fills all three (same position in each list).
 *  - Water volume is asked in 20 and 21: one input fills both.
 *  - YIP rounds: National's form jumps from 50 back to 10 (a loop). We go on to 31 and 32.
 *  - Questions National marks "write NA / 0 if nil" are optional here and filled at export.
 */

import { NATIONAL_QUESTIONS, type NationalQuestion } from "./national-form-2026";

export type Answers = Record<string, string>; // key = National question number as a string ("1".."78")

export type InputKind = "text" | "long" | "int" | "decimal" | "url" | "email" | "date" | "choice";

export type SmartMeta = {
  /** Plain-English label shown to the person. */
  label: string;
  hint?: string;
  kind: InputKind;
  /** Asked, but may be left blank (National's "write NA / 0" or optional). */
  optional?: boolean;
  /** What a blank becomes in National's data. */
  blank?: "NA" | "0";
  /** Shown as a long list (select) instead of big buttons. */
  longList?: boolean;
};

const Q = new Map<number, NationalQuestion>(NATIONAL_QUESTIONS.map((q) => [q.no, q]));
export const nationalQuestion = (no: number) => Q.get(no)!;

/** Every question the short form can show (National never reaches 11, 13-18, 20, 23, 24, 30, 33, 61). */
export const SMART: Readonly<Record<number, SmartMeta>> = {
  1: { label: "Your name", kind: "text" },
  2: { label: "Your role in the chapter", kind: "choice" },
  4: { label: "Your email", kind: "email" },
  5: { label: "Date of the activity", kind: "date" },
  6: { label: "Chapter", kind: "choice", longList: true },
  7: { label: "Region", kind: "choice", longList: true },
  9: { label: "Activity partner, if any", hint: "Leave blank if there was none.", kind: "text", optional: true, blank: "NA" },
  10: { label: "Which vertical ran this?", kind: "choice" },
  12: { label: "Who took part?", kind: "choice" },
  19: { label: "Saplings or trees planted", kind: "int", optional: true },
  21: { label: "Water body rejuvenated (cubic metres)", kind: "decimal" },
  22: { label: "E-waste collected (kg)", kind: "decimal", optional: true },
  25: { label: "What happened? (about 100 words)", kind: "long" },
  26: { label: "Yi members who took part", hint: "Leave blank if none.", kind: "int", optional: true, blank: "0" },
  27: { label: "Thalir (school) students who took part", hint: "Leave blank if none.", kind: "int", optional: true, blank: "0" },
  28: { label: "YUVA (college) students who took part", hint: "Leave blank if none.", kind: "int", optional: true, blank: "0" },
  29: { label: "Type of community", kind: "choice" },
  31: { label: "Social media post link", hint: "Optional.", kind: "url", optional: true },
  32: { label: "Google Drive link to the photos", hint: "Leave blank if you have none.", kind: "url", optional: true, blank: "NA" },
  34: { label: "Name of the school", hint: "Optional.", kind: "text", optional: true },
  35: { label: "Name of the college", kind: "text" },
  36: { label: "Name of the RI cluster", kind: "text" },
  37: { label: "Where were the trees planted? (Google Maps link)", kind: "text" },
  38: { label: "Where is the pond? (Google Maps link)", kind: "text" },
  39: { label: "Which Thalir programme?", kind: "choice" },
  40: { label: "Date the MOU was signed", kind: "date" },
  41: { label: "Is the MOU uploaded on National's MOU link?", kind: "choice" },
  42: {
    label: "Upload the MOU on National's link, then type 'Uploaded' here",
    hint: "Single MOU: https://forms.office.com/r/1UFA60xW2K · Cluster MOU: https://forms.office.com/r/34naDiXeXx",
    kind: "text",
  },
  43: { label: "Which YIP round?", kind: "choice" },
  44: { label: "Schools that took part", kind: "int" },
  45: { label: "Students that took part", kind: "int" },
  46: { label: "Awards given", hint: "Leave blank if none.", kind: "int", optional: true, blank: "NA" },
  47: { label: "Chief guest's name", hint: "Leave blank if none.", kind: "text", optional: true, blank: "NA" },
  48: { label: "Chief guest's full designation", hint: "Leave blank if none.", kind: "text", optional: true, blank: "NA" },
  49: { label: "EC members who took part", hint: "Leave blank if none.", kind: "int", optional: true, blank: "0" },
  50: { label: "Non-EC members who took part", hint: "Leave blank if none.", kind: "int", optional: true, blank: "0" },
  51: { label: "Prospective members present", hint: "Leave blank if none.", kind: "int", optional: true, blank: "0" },
  52: { label: "Was an honorary member present?", kind: "choice" },
  53: { label: "Names of the honorary members", kind: "text" },
  54: { label: "Students onboarded", kind: "int" },
  55: { label: "Who took part?", kind: "choice" },
  56: { label: "Name of the sport (all of them, if more than one)", kind: "text" },
  57: { label: "Event or competition?", kind: "choice" },
  58: { label: "Which Yi project or initiative did this event promote?", kind: "text" },
  59: { label: "Institutions that took part", kind: "text" },
  60: { label: "Name of the rural pocket", kind: "text" },
  62: { label: "What kind of Masoom activity?", kind: "choice" },
  63: { label: "What kind of Accessibility activity?", kind: "choice" },
  64: { label: "What kind of Entrepreneurship activity?", kind: "choice" },
  65: { label: "What kind of Innovation activity?", kind: "choice" },
  66: { label: "What kind of Road Safety activity?", kind: "choice" },
  67: { label: "What kind of Climate Change activity?", kind: "choice" },
  68: { label: "What kind of Learning activity?", kind: "choice" },
  69: { label: "What kind of Health activity?", kind: "choice" },
  70: { label: "Which CMP is this? (Common Minimum Programme)", kind: "choice" },
  71: { label: "Yi members who took part", kind: "int" },
  72: { label: "Name of the YUVA college", kind: "text" },
  73: { label: "Name of the Thalir school", kind: "text" },
  74: { label: "Name of the rural community", kind: "text" },
  75: { label: "Which YUVA programme?", kind: "choice" },
  76: { label: "Which CMP is this? (Common Minimum Programme)", kind: "choice" },
  77: { label: "People in the rural community reached directly", kind: "int" },
  78: { label: "Describe the rounds", kind: "long" },
};

/** National asks these as the second half of a matrix pair; one input fills both. */
const MATRIX_ROW: Readonly<Record<number, number>> = { 3: 2, 8: 7 };
/** Our own "go to" where National's form loops (YIP: 50 -> 10). */
const OVERRIDE_NEXT: Readonly<Record<number, number>> = { 50: 31 };
/** Questions the person's details card fills (name, role, email, chapter, region). */
export const PROFILE_QUESTIONS = [1, 2, 4, 6, 7] as const;
export const STAKEHOLDER_QUESTIONS = [12, 55, 61] as const;
export const WATER_QUESTIONS = [20, 21] as const;

export const isBlank = (v: string | undefined | null) => v == null || v.trim() === "";

/**
 * The questions shown, in order, for these answers. A choice question that steers the
 * form stops the walk until it is answered, so later questions appear as you go.
 */
export function visibleQuestions(answers: Answers): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  let no: number | "end" | null = 1;
  while (typeof no === "number" && no <= NATIONAL_QUESTIONS.length) {
    if (seen.has(no)) break; // never loop
    seen.add(no);
    const q = Q.get(no);
    if (!q) break;
    if (MATRIX_ROW[no]) {
      no = no + 1;
      continue;
    }
    out.push(no);
    const a: string | undefined = answers[String(no)];
    const steers = Object.keys(q.branches).length > 0;
    if (steers && isBlank(a)) break;
    let next: number | "end" | null = null;
    if (!isBlank(a) && q.branches[a!] !== undefined) next = q.branches[a!];
    if (next === null) next = OVERRIDE_NEXT[no] ?? q.next ?? no + 1;
    no = next;
  }
  return out;
}

const INT = /^\d+$/;
const DEC = /^\d+(\.\d+)?$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Problems with the answers, by question number. Empty = ready to file. */
export function validateAnswers(answers: Answers, todayIst: string): Record<number, string> {
  const errors: Record<number, string> = {};
  const visible = visibleQuestions(answers);
  if (visible[visible.length - 1] !== 32) errors[visible[visible.length - 1] ?? 1] = "Please answer this to go on.";
  for (const no of visible) {
    const meta = SMART[no];
    const q = Q.get(no)!;
    const v = (answers[String(no)] ?? "").trim();
    if (!v) {
      if (!meta?.optional && q.required) errors[no] = "Please fill this in.";
      continue;
    }
    if (q.choices.length && meta?.kind === "choice" && !q.choices.includes(answers[String(no)]!)) errors[no] = "Please pick one of the choices.";
    if (meta?.kind === "int" && !INT.test(v)) errors[no] = "Whole numbers only, like 25.";
    if (meta?.kind === "decimal" && !DEC.test(v)) errors[no] = "Numbers only, like 12.5.";
    if (meta?.kind === "email" && !EMAIL.test(v)) errors[no] = "Please check the email.";
    if (meta?.kind === "date") {
      if (!DATE.test(v)) errors[no] = "Please pick a date.";
      else if (no === 5 && v > todayIst) errors[no] = "The activity date can't be in the future.";
    }
    if (meta?.kind === "long" && v.length > 4000) errors[no] = "Please keep it under 4,000 characters.";
    if (meta?.kind !== "long" && v.length > 1000) errors[no] = "Please keep it under 1,000 characters.";
  }
  return errors;
}

/**
 * The card as National's form would hold it: question id -> answer, for every question
 * on the person's path, with National's "NA" / "0" filler for blanks, and the merged
 * questions (matrix rows, stakeholder, water) copied into each of their fields.
 */
export function toNationalAnswers(answers: Answers): Record<string, string> {
  const byNo: Record<number, string> = {};
  for (const no of visibleQuestions(answers)) {
    const v = answers[String(no)];
    // choices keep National's exact string; typed answers are trimmed
    if (!isBlank(v)) byNo[no] = Q.get(no)!.choices.length ? v! : v!.trim();
    else if (SMART[no]?.blank) byNo[no] = SMART[no]!.blank!;
  }
  // matrix pairs: the row question carries the same answer
  for (const [row, group] of Object.entries(MATRIX_ROW)) if (byNo[group] !== undefined) byNo[Number(row)] = byNo[group];
  // stakeholder: same position in each of National's three lists
  const sh = STAKEHOLDER_QUESTIONS.find((n) => byNo[n] !== undefined);
  if (sh !== undefined) {
    const i = Q.get(sh)!.choices.indexOf(byNo[sh]);
    if (i >= 0) for (const n of STAKEHOLDER_QUESTIONS) byNo[n] = Q.get(n)!.choices[i] ?? byNo[n];
  }
  // water volume: one number, both fields
  const w = WATER_QUESTIONS.find((n) => byNo[n] !== undefined);
  if (w !== undefined) for (const n of WATER_QUESTIONS) byNo[n] = byNo[w];
  const out: Record<string, string> = {};
  for (const [no, v] of Object.entries(byNo)) out[Q.get(Number(no))!.id] = v;
  return out;
}

/** Back from stored National answers (question id -> value) to form answers (number -> value). */
export function fromNationalAnswers(stored: Record<string, string>): Answers {
  const byId = new Map(NATIONAL_QUESTIONS.map((q) => [q.id, q.no]));
  const raw: Answers = {};
  for (const [id, v] of Object.entries(stored ?? {})) {
    const no = byId.get(id);
    if (no) raw[String(no)] = v;
  }
  // keep only what the walk shows, and undo export filler
  const out: Answers = {};
  for (const no of visibleQuestions(raw)) {
    const v = raw[String(no)];
    if (v === undefined) continue;
    if (SMART[no]?.blank && v === SMART[no]!.blank) continue;
    out[String(no)] = v;
  }
  return out;
}

/** The three answers a duplicate is judged on. */
export function duplicateKey(answers: Answers): { chapter: string; date: string; vertical: string } | null {
  const chapter = answers["6"], date = answers["5"], vertical = answers["10"];
  if (isBlank(chapter) || isBlank(date) || isBlank(vertical)) return null;
  return { chapter: chapter!, date: date!, vertical: vertical! };
}

/** Short words for a card in a list: "Health · Mental Wellness & Life Skills Training". */
export function cardTitle(answers: Answers): string {
  const vertical = (answers["10"] ?? "").trim();
  const kind = [39, 43, 62, 63, 64, 65, 66, 67, 68, 69, 75, 57]
    .map((n) => answers[String(n)])
    .find((v) => !isBlank(v));
  return [vertical, kind?.trim()].filter(Boolean).join(" · ") || "Health Card";
}

/** Display text for a National choice (National's strings carry stray spaces and tabs). */
export const choiceText = (s: string) => s.replace(/\s+/g, " ").trim();

/** India's date today, YYYY-MM-DD. */
export const indiaToday = (now = Date.now()) => new Date(now + 5.5 * 3600_000).toISOString().slice(0, 10);
