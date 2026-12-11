import Link from "next/link";
import { resolveRmScope } from "@/lib/yi-future/auth/rm-scope";
import { getChapterCounts } from "@/lib/yi-future/rm-data";

export const dynamic = "force-dynamic";

export default async function RegionalChaptersPage() {
  const scope = await resolveRmScope();
  if (scope.status !== "ok") return null; // layout renders the explicit notice

  const rows = await getChapterCounts(scope.chapters, scope.editionIds);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-navy">Chapters in your zone</h1>
      {rows.length === 0 ? (
        <p className="text-sm text-navy/60">No active chapters in your zone.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-navy/10 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-navy/5 text-left text-xs text-navy/60">
              <tr>
                <th className="px-3 py-2">Chapter</th>
                <th className="px-3 py-2">Zone</th>
                <th className="px-3 py-2 text-right">Delegates</th>
                <th className="px-3 py-2 text-right">Teams</th>
                <th className="px-3 py-2 text-right">Locked</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-navy/5">
                  <td className="px-3 py-2">
                    <span className="font-medium text-navy">{r.name}</span>
                    {r.city && r.city !== r.name && (
                      <span className="text-navy/50"> · {r.city}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-navy/70">{r.region}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <Link
                      className="underline"
                      href={`/yi-future/regional/delegates?chapter=${r.id}`}
                    >
                      {r.delegates.toLocaleString("en-IN")}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <Link
                      className="underline"
                      href={`/yi-future/regional/teams?chapter=${r.id}`}
                    >
                      {r.teams.toLocaleString("en-IN")}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.frozenTeams.toLocaleString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
