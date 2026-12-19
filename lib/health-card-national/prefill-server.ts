import "server-only";

import { hcDb, HC_TABLE, loadChapterOptions } from "./server";
import { fromNationalAnswers } from "./smart-form";
import { buildPrefill, EMPTY_PREFILL, type Prefill, type YiEvent } from "./prefill";
import { memoryAllowed } from "./access";

const DAY = 86_400_000;
const indiaDay = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 10);

/**
 * READ-ONLY. What the form may offer a filer of this chapter: the chapter's earlier cards
 * (for "File like last time" and the name chips) and Yi Connect's own events and planned
 * activities within a week before the activity date. Every query is a select; any one of
 * them failing just leaves that part empty.
 * `myChapters` = the filer's own chapters (getHcAccess). Another chapter's memory is never
 * read: the answer is the empty offers.
 */
export async function loadPrefill(chapterLabel: string, date: string, myChapters: readonly string[]): Promise<Prefill> {
  if (!memoryAllowed(myChapters, chapterLabel)) return EMPTY_PREFILL;
  const db = hcDb();
  let cards: Array<{ answers: Record<string, string>; date: string }> = [];
  try {
    const { data } = await db.from(HC_TABLE).select("answers, activity_date").eq("chapter_label", chapterLabel).eq("is_removed", false).order("activity_date", { ascending: false }).limit(80);
    cards = ((data ?? []) as Array<{ answers: Record<string, string>; activity_date: string }>).map((r) => ({ answers: fromNationalAnswers(r.answers), date: r.activity_date }));
  } catch {
    cards = [];
  }

  const events: YiEvent[] = [];
  const chapterId = (await loadChapterOptions()).find((c) => c.label === chapterLabel)?.chapterId ?? null;
  const at = Date.parse(`${date}T00:00:00+05:30`);
  if (chapterId && !Number.isNaN(at)) {
    const from = new Date(at - 7 * DAY).toISOString();
    const to = new Date(at + 2 * DAY).toISOString();
    try {
      const { data } = await db
        .from("events")
        .select("id, title, category, status, start_date, venue_address")
        .eq("chapter_id", chapterId)
        .eq("is_active", true)
        .neq("status", "cancelled")
        .neq("status", "draft")
        .gte("start_date", from)
        .lt("start_date", to)
        .order("start_date", { ascending: false })
        .limit(8);
      const rows = (data ?? []) as Array<{ id: string; title: string; category: string | null; start_date: string; venue_address: string | null }>;
      const counts = new Map<string, number>();
      if (rows.length) {
        const { data: ins } = await db.from("event_checkins").select("event_id").in("event_id", rows.map((r) => r.id)).eq("attendee_type", "member").limit(5000);
        for (const c of (ins ?? []) as Array<{ event_id: string }>) counts.set(c.event_id, (counts.get(c.event_id) ?? 0) + 1);
      }
      for (const r of rows) events.push({ id: r.id, kind: "event", title: r.title, date: indiaDay(r.start_date), venue: r.venue_address, verticalName: null, category: r.category, checkedIn: counts.get(r.id) ?? null });
    } catch {
      /* no events offered */
    }
    try {
      const { data } = await db
        .from("planned_activities")
        .select("id, activity_name, planned_date, status, verticals(name)")
        .eq("chapter_id", chapterId)
        .gte("planned_date", new Date(at - 7 * DAY + 5.5 * 3600_000).toISOString().slice(0, 10))
        .lte("planned_date", date)
        .neq("status", "cancelled")
        .order("planned_date", { ascending: false })
        .limit(8);
      for (const r of (data ?? []) as unknown as Array<{ id: string; activity_name: string; planned_date: string; verticals: { name: string } | Array<{ name: string }> | null }>) {
        const v = Array.isArray(r.verticals) ? r.verticals[0] : r.verticals;
        events.push({ id: r.id, kind: "planned", title: r.activity_name, date: r.planned_date, venue: null, verticalName: v?.name ?? null, category: null, checkedIn: null });
      }
    } catch {
      /* no planned activities offered */
    }
  }
  return buildPrefill(cards, events);
}
