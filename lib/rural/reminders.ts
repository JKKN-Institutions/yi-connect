/**
 * Timed RI reminders (weekly "no help in 30 days", monthly "add last month's income").
 * SERVER ONLY, and never exported from a "use server" file: only the cron routes call these.
 * Alert text shows on lock screens: counts and the chapter name only, never a person's name,
 * phone or income. Made-up demo people (is_demo) are never counted.
 */
import "server-only";
import { riDb, indiaToday } from "./db";
import { RURAL_APP, CHAPTER_ROLES, GAP_DAYS } from "./constants";
import { sendRuralAlert, type RuralAlert } from "./push";

export type ReminderKind = "help-gap" | "income";

export type ChapterReminder = {
  chapter_id: string; chapter: string; count: number; recipients: number; alert: RuralAlert;
  result?: { sent: number; failed: number; skipped?: string; error?: string };
};

const PAGE = 1000; // PostgREST returns at most this many rows per request: read in pages.

async function readAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error("Could not read RI data for reminders");
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

const shiftDays = (ymd: string, days: number) => {
  const d = new Date(ymd + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** First day of last month and of this month, in India time (YYYY-MM-01). */
export function monthKeys(today = indiaToday()) {
  const [y, m] = today.split("-").map(Number);
  const thisMonth = `${y}-${String(m).padStart(2, "0")}-01`;
  const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1;
  const lastMonth = `${ly}-${String(lm).padStart(2, "0")}-01`;
  const lastMonthName = new Date(lastMonth + "T00:00:00Z").toLocaleString("en-IN", { month: "long", timeZone: "UTC" });
  return { thisMonth, lastMonth, lastMonthName };
}

const people = (n: number) => (n === 1 ? "1 entrepreneur" : `${n} entrepreneurs`);

/** Exact alert text. Kept here so the Director can read and approve it in one place. */
export function alertText(kind: ReminderKind, chapterId: string, chapterName: string, count: number, lastMonthName = ""): RuralAlert {
  if (kind === "help-gap") {
    return {
      title: "Yi RI: help reminder",
      body: `${people(count)} in ${chapterName} chapter ${count === 1 ? "has" : "have"} had no help in ${GAP_DAYS} days. Tap to see who.`,
      url: `/rural/chapter?c=${chapterId}&due=1`,
      tag: `ri-gap-${chapterId}`,
    };
  }
  return {
    title: "Yi RI: income reminder",
    body: `Add ${lastMonthName} income for ${people(count)} in ${chapterName} chapter.`,
    url: `/rural/chapter?c=${chapterId}`,
    tag: `ri-income-${chapterId}`,
  };
}

/** Real (non-demo) entrepreneurs who should be counted, per chapter, for this reminder. */
async function countsByChapter(kind: ReminderKind): Promise<{ counts: Map<string, number>; lastMonthName: string }> {
  const db = riDb();
  const today = indiaToday();
  const { thisMonth, lastMonth, lastMonthName } = monthKeys(today);

  // help-gap: signed up 30+ days ago. income: signed up before this month began (so they existed last month).
  const signedUpBefore = kind === "help-gap"
    ? new Date(Date.now() - GAP_DAYS * 86400_000).toISOString()
    : new Date(thisMonth + "T00:00:00+05:30").toISOString();

  const ents = await readAll<{ id: string; chapter_id: string }>((a, b) =>
    db.from("ri_entrepreneurs").select("id, chapter_id").eq("is_demo", false).lte("created_at", signedUpBefore).order("id").range(a, b));
  if (!ents.length) return { counts: new Map(), lastMonthName };

  // Who is covered: helped on or after today minus 30 days (same rule as the chapter page), or income added for last month.
  const covered = new Set(
    (kind === "help-gap"
      ? await readAll<{ entrepreneur_id: string }>((a, b) =>
          db.from("ri_help_logs").select("entrepreneur_id").gte("happened_on", shiftDays(today, -GAP_DAYS)).order("id").range(a, b))
      : await readAll<{ entrepreneur_id: string }>((a, b) =>
          db.from("ri_income_entries").select("entrepreneur_id").eq("month", lastMonth).order("id").range(a, b))
    ).map((r) => r.entrepreneur_id),
  );

  const counts = new Map<string, number>();
  for (const e of ents) if (!covered.has(e.id)) counts.set(e.chapter_id, (counts.get(e.chapter_id) ?? 0) + 1);
  return { counts, lastMonthName };
}

/** Login ids of each chapter's RI team (app='rural': ri_chair / ri_co_chair / ri_member) plus its Chapter Chair and
 *  Co-Chair (app='yi': chapter_chair / chapter_co_chair), keyed by chapter name. Director box 17 Dec 10:2x. */
async function riTeamsByChapter(chapterNames: string[]): Promise<Map<string, string[]>> {
  const dir = riDb().schema("yi_directory");
  const out = new Map<string, string[]>();
  if (!chapterNames.length) return out;
  const { data: roles } = await dir.from("role_assignments").select("person_id, yi_chapter")
    .eq("app", RURAL_APP).eq("is_active", true).in("role", CHAPTER_ROLES.map((r) => r.key)).in("yi_chapter", chapterNames);
  const { data: chairs } = await dir.from("role_assignments").select("person_id, yi_chapter")
    .eq("app", "yi").eq("is_active", true).in("role", ["chapter_chair", "chapter_co_chair"]).in("yi_chapter", chapterNames);
  const all = [...(roles ?? []), ...(chairs ?? [])];
  if (!all.length) return out;
  const { data: ppl } = await dir.from("people").select("id, user_id").in("id", [...new Set(all.map((r) => r.person_id))]).eq("is_active", true);
  const userOf = new Map((ppl ?? []).filter((p) => p.user_id).map((p) => [p.id, p.user_id as string]));
  for (const r of all) {
    const u = userOf.get(r.person_id);
    if (!u) continue;
    const list = out.get(r.yi_chapter) ?? [];
    if (!list.includes(u)) list.push(u);
    out.set(r.yi_chapter, list);
  }
  return out;
}

export const pushConfigured = () => Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

/**
 * Work out (and unless dryRun, send) one reminder per chapter with a count above zero.
 * Chapters with nobody to remind, or no RI team, are skipped. Never sends when push keys are missing.
 */
export async function runRiReminder(kind: ReminderKind, opts: { dryRun?: boolean } = {}): Promise<ChapterReminder[]> {
  const { counts, lastMonthName } = await countsByChapter(kind);
  if (!counts.size) return [];
  const { data: chapters } = await riDb().schema("yi").from("chapters").select("id, name").in("id", [...counts.keys()]);
  const nameOf = new Map((chapters ?? []).map((c) => [c.id as string, c.name as string]));
  const teams = await riTeamsByChapter([...new Set(nameOf.values())]);

  const out: ChapterReminder[] = [];
  for (const [chapterId, count] of counts) {
    const name = nameOf.get(chapterId);
    if (!name || count === 0) continue;
    const to = teams.get(name) ?? [];
    const alert = alertText(kind, chapterId, name, count, lastMonthName);
    const row: ChapterReminder = { chapter_id: chapterId, chapter: name, count, recipients: to.length, alert };
    if (opts.dryRun) row.result = { sent: 0, failed: 0, skipped: "dry-run" };
    else if (!to.length) row.result = { sent: 0, failed: 0, skipped: "no-one" };
    else row.result = await sendRuralAlert(to, alert);
    out.push(row);
  }
  return out.sort((a, b) => a.chapter.localeCompare(b.chapter));
}
