import Link from "next/link";
import { resolveRmScope } from "@/lib/yi-future/auth/rm-scope";
import { getChapterCounts } from "@/lib/yi-future/rm-data";

export const dynamic = "force-dynamic";

export default async function RegionalOverviewPage() {
  const scope = await resolveRmScope();
  if (scope.status !== "ok") return null; // layout renders the explicit notice

  const rows = await getChapterCounts(scope.chapters, scope.editionIds);
  const totals = rows.reduce(
    (a, r) => ({
      delegates: a.delegates + r.delegates,
      teams: a.teams + r.teams,
      frozenTeams: a.frozenTeams + r.frozenTeams,
      activeChapters: a.activeChapters + (r.delegates > 0 ? 1 : 0),
    }),
    { delegates: 0, teams: 0, frozenTeams: 0, activeChapters: 0 }
  );

  const tiles = [
    { label: "Chapters in your zone", value: rows.length },
    { label: "Chapters with delegates", value: totals.activeChapters },
    { label: "Delegates", value: totals.delegates },
    { label: "Teams", value: totals.teams },
    { label: "Teams locked", value: totals.frozenTeams },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-navy">Zone overview</h1>
      {scope.editionIds.length === 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          No edition is linked to your role and no edition is active, so all
          numbers are zero.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border border-navy/10 bg-white p-4">
            <p className="text-xs text-navy/60">{t.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-navy">
              {t.value.toLocaleString("en-IN")}
            </p>
          </div>
        ))}
      </div>
      <Link
        href="/yi-future/regional/chapters"
        className="inline-block text-sm font-medium text-navy underline"
      >
        See each chapter
      </Link>
    </div>
  );
}
