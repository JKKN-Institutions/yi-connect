import { resolveRmScope } from "@/lib/yi-future/auth/rm-scope";
import { createServiceClient } from "@/lib/yi-future/supabase/server";
import { RM_PAGE_SIZE, chapterFilter, pageFromParam } from "@/lib/yi-future/rm-data";
import { ChapterChips, Pager } from "../_components/RegionalList";

export const dynamic = "force-dynamic";

// Deliberately no email, phone, WhatsApp or access code: an RM's view is for
// oversight, not contact. Contact stays with the chapter team.
type DelegateRow = {
  id: string;
  full_name: string;
  course: string | null;
  year_of_study: string | number | null;
  chapter_id: string;
};

export default async function RegionalDelegatesPage({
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

  let rows: DelegateRow[] = [];
  let total = 0;
  if (chapterIds.length > 0 && scope.editionIds.length > 0) {
    const svc = await createServiceClient();
    const from = (page - 1) * RM_PAGE_SIZE;
    const { data, count } = await svc
      .schema("future")
      .from("delegates")
      .select("id, full_name, course, year_of_study, chapter_id", { count: "exact" })
      .in("chapter_id", chapterIds)
      .in("edition_id", scope.editionIds)
      .eq("is_active", true)
      .order("full_name")
      .range(from, from + RM_PAGE_SIZE - 1);
    rows = (data as DelegateRow[] | null) ?? [];
    total = count ?? 0;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-navy">Delegates</h1>
      <ChapterChips
        basePath="/yi-future/regional/delegates"
        chapters={scope.chapters}
        current={chapter}
      />
      <Pager
        basePath="/yi-future/regional/delegates"
        chapter={chapter}
        page={page}
        total={total}
        pageSize={RM_PAGE_SIZE}
      />
      {rows.length === 0 ? (
        <p className="text-sm text-navy/60">No delegates to show.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-navy/10 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-navy/5 text-left text-xs text-navy/60">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Chapter</th>
                <th className="px-3 py-2">Course</th>
                <th className="px-3 py-2">Year</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id} className="border-t border-navy/5">
                  <td className="px-3 py-2 font-medium text-navy">{d.full_name}</td>
                  <td className="px-3 py-2 text-navy/70">{names.get(d.chapter_id) ?? "—"}</td>
                  <td className="px-3 py-2 text-navy/70">{d.course ?? "—"}</td>
                  <td className="px-3 py-2 text-navy/70">{d.year_of_study ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
