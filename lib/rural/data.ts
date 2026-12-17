import "server-only";
import { riDb } from "./db";
import { GAP_DAYS } from "./constants";

export type EntRow = {
  id: string; ri_code: string; full_name: string; business_name: string | null; business_type: string;
  village: string | null; stage: string; photo_path: string | null; chapter_id: string; created_at: string;
  start_monthly_income: number | null;
  last_help_on: string | null; help_count: number; latest_income: number | null;
};

export const daysSince = (d: string | null) =>
  d == null ? null : Math.floor((Date.now() - new Date(d + (d.length === 10 ? "T00:00:00" : "")).getTime()) / 86400_000);

export function isGap(e: Pick<EntRow, "last_help_on">) {
  if (!e.last_help_on) return true;
  return (daysSince(e.last_help_on) ?? 0) > GAP_DAYS;
}

/** Entrepreneurs with their latest help and income. Caller must have checked chapter access. */
export async function listEntrepreneurs(demo: boolean, chapterIds: string[] | "all"): Promise<EntRow[]> {
  let q = riDb().from("ri_entrepreneurs").select(
    "id, ri_code, full_name, business_name, business_type, village, stage, photo_path, chapter_id, created_at, start_monthly_income, ri_help_logs(happened_on), ri_income_entries(month, amount)"
  ).eq("is_demo", demo).order("seq", { ascending: true });
  if (chapterIds !== "all") q = q.in("chapter_id", chapterIds);
  const { data, error } = await q;
  if (error) throw new Error("Could not load entrepreneurs");
  return (data ?? []).map((r) => {
    const helps = (r.ri_help_logs as { happened_on: string }[]) ?? [];
    const inc = ((r.ri_income_entries as { month: string; amount: number }[]) ?? []).sort((a, b) => b.month.localeCompare(a.month));
    return {
      id: r.id, ri_code: r.ri_code, full_name: r.full_name, business_name: r.business_name, business_type: r.business_type,
      village: r.village, stage: r.stage, photo_path: r.photo_path, chapter_id: r.chapter_id, created_at: r.created_at,
      start_monthly_income: r.start_monthly_income, last_help_on: helps.map((h) => h.happened_on).sort().at(-1) ?? null,
      help_count: helps.length, latest_income: inc[0]?.amount ?? null,
    };
  });
}

export type ChapterTotal = {
  chapter_id: string; name: string; city: string; state: string; region: string | null;
  onboarded: number; never_helped: number; helped_30d: number; help_count: number; session_count: number;
  last_help_on: string | null; growing_or_scaling: number; uplift: number;
};

/** Totals only: no names, no single person's income. */
export async function chapterTotals(demo: boolean): Promise<ChapterTotal[]> {
  const { data, error } = await riDb().from("ri_chapter_totals").select("*").eq("is_demo", demo);
  if (error) throw new Error("Could not load totals");
  return (data ?? []).map((r) => ({
    chapter_id: r.chapter_id, name: r.name, city: r.city ?? r.name, state: r.state ?? "Other", region: r.region,
    onboarded: Number(r.onboarded), never_helped: Number(r.never_helped), helped_30d: Number(r.helped_30d),
    help_count: Number(r.help_count), session_count: Number(r.session_count), last_help_on: r.last_help_on,
    growing_or_scaling: Number(r.growing_or_scaling), uplift: Number(r.income_now_sum) - Number(r.income_start_sum),
  }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One entrepreneur of the right kind (demo or real), or null. Caller checks the chapter. */
export async function getEntrepreneur(demo: boolean, id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await riDb().from("ri_entrepreneurs").select("*").eq("id", id).eq("is_demo", demo).maybeSingle();
  return data;
}
