/**
 * Read-only data for the Regional Manager pages. Every query is limited to
 * the RM's own chapters AND edition(s) from resolveRmScope(); an empty scope
 * returns empty results without querying (never an unfiltered read).
 */
import { createServiceClient } from "@/lib/yi-future/supabase/server";
import type { RmChapter } from "@/lib/yi-future/auth/rm-scope";

export type ChapterCounts = RmChapter & {
  delegates: number;
  teams: number;
  frozenTeams: number;
};

async function countRows(
  table: "delegates" | "teams",
  chapterId: string,
  editionIds: string[],
  extra?: { column: string; value: boolean }
): Promise<number> {
  const svc = await createServiceClient();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let q = (svc as any)
    .schema("future")
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq("chapter_id", chapterId)
    .in("edition_id", editionIds);
  if (table === "delegates") q = q.eq("is_active", true);
  if (extra) q = q.eq(extra.column, extra.value);
  const { count } = await q;
  return count ?? 0;
}

/** Per-chapter counts for the RM's chapters. Exact counts, no row cap. */
export async function getChapterCounts(
  chapters: RmChapter[],
  editionIds: string[]
): Promise<ChapterCounts[]> {
  if (chapters.length === 0 || editionIds.length === 0) {
    return chapters.map((c) => ({ ...c, delegates: 0, teams: 0, frozenTeams: 0 }));
  }
  return Promise.all(
    chapters.map(async (c) => {
      const [delegates, teams, frozenTeams] = await Promise.all([
        countRows("delegates", c.id, editionIds),
        countRows("teams", c.id, editionIds),
        countRows("teams", c.id, editionIds, { column: "is_frozen", value: true }),
      ]);
      return { ...c, delegates, teams, frozenTeams };
    })
  );
}

export const RM_PAGE_SIZE = 100;

export function pageFromParam(raw: string | string[] | undefined): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

/** Keep a chapter filter only if it is one of the RM's own chapters. */
export function chapterFilter(
  raw: string | string[] | undefined,
  chapterIds: string[]
): string | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v && chapterIds.includes(v) ? v : null;
}
