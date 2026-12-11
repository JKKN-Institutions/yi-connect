import { resolveRmScope } from "@/lib/yi-future/auth/rm-scope";
import { createServiceClient } from "@/lib/yi-future/supabase/server";
import { RM_PAGE_SIZE, chapterFilter, pageFromParam } from "@/lib/yi-future/rm-data";
import { ChapterChips, Pager } from "../_components/RegionalList";

export const dynamic = "force-dynamic";

type TeamRow = {
  id: string;
  team_name: string;
  status: string | null;
  is_frozen: boolean | null;
  chapter_id: string;
};

export default async function RegionalTeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ chapter?: string; page?: string }>;
}) {
  const scope = await resolveRmScope();
  if (scope.status !== "ok") return null; // layout renders the explicit notice

  const sp = await searchParams;
  const chapter = chapterFilter(sp.chapter, scope.chapterIds);
  const page = pageFromParam(sp.page);
  const chapterIds = chapter ? [chapter] : scope.chapterIds;
  const names = new Map(scope.chapters.map((c) => [c.id, c.name]));

  let rows: TeamRow[] = [];
  let total = 0;
  if (chapterIds.length > 0 && scope.editionIds.length > 0) {
    const svc = await createServiceClient();
    const from = (page - 1) * RM_PAGE_SIZE;
    const { data, count } = await svc
      .schema("future")
      .from("teams")
      .select("id, team_name, status, is_frozen, chapter_id", { count: "exact" })
      .in("chapter_id", chapterIds)
      .in("edition_id", scope.editionIds)
      .order("team_name")
      .range(from, from + RM_PAGE_SIZE - 1);
    rows = (data as TeamRow[] | null) ?? [];
    total = count ?? 0;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-navy">Teams</h1>
      <ChapterChips
        basePath="/yi-future/regional/teams"
        chapters={scope.chapters}
        current={chapter}
      />
      <Pager
        basePath="/yi-future/regional/teams"
        chapter={chapter}
        page={page}
        total={total}
        pageSize={RM_PAGE_SIZE}
      />
      {rows.length === 0 ? (
        <p className="text-sm text-navy/60">No teams to show.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-navy/10 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-navy/5 text-left text-xs text-navy/60">
              <tr>
                <th className="px-3 py-2">Team</th>
                <th className="px-3 py-2">Chapter</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Locked</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="border-t border-navy/5">
                  <td className="px-3 py-2 font-medium text-navy">{t.team_name}</td>
                  <td className="px-3 py-2 text-navy/70">{names.get(t.chapter_id) ?? "—"}</td>
                  <td className="px-3 py-2 text-navy/70">
                    {(t.status ?? "—").replace(/_/g, " ")}
                  </td>
                  <td className="px-3 py-2 text-navy/70">{t.is_frozen ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
