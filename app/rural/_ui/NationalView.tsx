import Link from "next/link";
import type { RuralViewer } from "@/lib/rural/access";
import { chapterTotals, daysSince, isGap, listEntrepreneurs, type ChapterTotal } from "@/lib/rural/data";
import { GAP_DAYS, rupees, STAGES } from "@/lib/rural/constants";
import { NoAccess, Shell, Stat } from "./Shell";
import { AppCard } from "./AppCard";

const SORTS = {
  onboarded: { label: "Most signed up", key: (t: Row) => t.onboarded },
  help: { label: "Most help given", key: (t: Row) => t.help_count },
  sessions: { label: "Most sessions", key: (t: Row) => t.session_count },
  care: { label: "Best follow-up", key: (t: Row) => (t.onboarded ? t.helped_30d / t.onboarded : 0) },
  income: { label: "Most income added", key: (t: Row) => t.uplift },
} as const;
type Row = ChapterTotal;

export async function NationalView({ v, sort }: { v: RuralViewer; sort?: string }) {
  if (!v.national) return <NoAccess reason="This page is for the national RI team only." />;
  const b = v.base;
  const sortKey = (sort && sort in SORTS ? sort : "care") as keyof typeof SORTS;
  const [rows, ents] = await Promise.all([chapterTotals(v.demo), listEntrepreneurs(v.demo, "all")]);
  const sum = (f: (r: Row) => number) => rows.reduce((s, r) => s + f(r), 0);
  const onboarded = sum((r) => r.onboarded);
  const active = rows.filter((r) => r.onboarded > 0);
  const states = new Set(active.map((r) => r.state));
  const gaps = ents.filter(isGap);
  const byStage = STAGES.map((s) => ({ ...s, n: ents.filter((e) => e.stage === s.key).length }));
  const chapterName = Object.fromEntries(rows.map((r) => [r.chapter_id, r.name]));

  // state -> chapters
  const byState = new Map<string, Row[]>();
  for (const r of rows) byState.set(r.state, [...(byState.get(r.state) ?? []), r]);
  const leaderboard = [...active].sort((a, b) => SORTS[sortKey].key(b) - SORTS[sortKey].key(a));
  const gapsByChapter = new Map<string, typeof gaps>();
  for (const g of gaps) gapsByChapter.set(g.chapter_id, [...(gapsByChapter.get(g.chapter_id) ?? []), g]);
  const silent = rows.filter((r) => r.onboarded === 0);

  return (
    <Shell v={v}>
      <h1 className="text-xl font-black text-[#000066]">India view</h1>
      <p className="mb-3 text-sm text-black/55">{v.demo ? "Made-up people, to show how it works." : "Every chapter\u2019s rural entrepreneurs, live."}</p>
      {!v.demo && <AppCard />}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Entrepreneurs signed up" value={onboarded.toLocaleString("en-IN")} tone="saffron" />
        <Stat label="Chapters active" value={`${active.length}/${rows.length}`} sub={`${states.size} states`} />
        <Stat label="Help given (all time)" value={sum((r) => r.help_count)} tone="green" sub={`${sum((r) => r.session_count)} sessions`} />
        <Stat label="Monthly income added" value={rupees(sum((r) => r.uplift))} tone="green" />
      </div>

      <div className="card mt-3 p-3">
        <div className="mb-2 text-sm font-bold text-[#000066]">Where they are</div>
        <div className="flex h-6 overflow-hidden rounded-full">
          {byStage.map((s, i) => s.n > 0 && (
            <div key={s.key} style={{ width: `${(s.n / Math.max(1, ents.length)) * 100}%` }}
              className={["bg-black/25", "bg-[#000066]", "bg-[#FD7215]", "bg-[#229434]"][i] + " grid place-items-center text-[11px] font-bold text-white"}>{s.n}</div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-black/60">{byStage.map((s) => <span key={s.key}>{s.label} {s.n}</span>)}</div>
      </div>

      <section className="mt-5">
        <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-red-600">Gap alerts ({gaps.length})</h2>
        <p className="mb-2 text-xs text-black/55">Signed up but no help logged, or nothing in the last {GAP_DAYS} days. Call the chapter, nudge them or offer help.</p>
        <div className="grid gap-2">
          {[...gapsByChapter.entries()].sort((a, b) => b[1].length - a[1].length).map(([cid, list]) => (
            <details key={cid} className="card p-3">
              <summary className="flex cursor-pointer items-center justify-between">
                <span className="font-semibold">{chapterName[cid]}</span>
                <span className="chip bg-red-50 text-red-700">{list.length} waiting</span>
              </summary>
              <ul className="mt-2 divide-y divide-black/5 text-sm">
                {list.map((e) => {
                  const d = daysSince(e.last_help_on);
                  return (
                    <li key={e.id} className="flex justify-between py-1.5">
                      <Link href={`${b}/e/${e.id}`} className="font-medium text-[#000066]">{e.ri_code} · {e.full_name}</Link>
                      <span className="text-xs text-red-600">{d == null ? `never helped (signed up ${daysSince(e.created_at.slice(0, 10))}d ago)` : `${d} days`}</span>
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}
          {silent.length > 0 && (
            <div className="card p-3 text-sm"><b>{silent.length} chapters with no one signed up yet:</b> {silent.slice(0, 12).map((s) => s.name).join(", ")}{silent.length > 12 ? ` and ${silent.length - 12} more` : ""}</div>
          )}
          {gaps.length === 0 && silent.length === 0 && <p className="card p-3 text-sm text-[#229434]">No gaps. Every entrepreneur got help in the last {GAP_DAYS} days.</p>}
        </div>
      </section>

      <section className="mt-5">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#000066]">Chapter leaderboard</h2>
        <div className="mb-2 flex flex-wrap gap-1">
          {Object.entries(SORTS).map(([k, s]) => (
            <Link key={k} href={`${b}/national?sort=${k}`} className={`chip ${k === sortKey ? "bg-[#000066] text-white" : "bg-black/5 text-black/70"}`}>{s.label}</Link>
          ))}
        </div>
        <ol className="card divide-y divide-black/5">
          {leaderboard.map((r, i) => (
            <li key={r.chapter_id} className="flex items-center gap-3 p-3">
              <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-black ${i === 0 ? "bg-[#FD7215] text-white" : i < 3 ? "bg-[#FD7215]/15 text-[#FD7215]" : "bg-black/5 text-black/60"}`}>{i + 1}</span>
              <Link href={`${b}/chapter?c=${r.chapter_id}`} className="flex-1">
                <div className="font-semibold">{r.name}</div>
                <div className="text-[11px] text-black/55">{r.onboarded} signed up · {r.help_count} help · {r.session_count} sessions · {r.onboarded ? Math.round((r.helped_30d / r.onboarded) * 100) : 0}% helped in {GAP_DAYS}d · {rupees(r.uplift)} added</div>
              </Link>
            </li>
          ))}
        </ol>
        <p className="mt-1 text-[11px] text-black/45">“Best follow-up” = share of a chapter&apos;s entrepreneurs who got help in the last {GAP_DAYS} days.</p>
      </section>

      <section className="mt-5">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#000066]">By state and city</h2>
        <div className="grid gap-2">
          {[...byState.entries()].filter(([, list]) => list.some((r) => r.onboarded > 0)).sort((a, b) => a[0].localeCompare(b[0])).map(([state, list]) => (
            <details key={state} className="card p-3" open>
              <summary className="flex cursor-pointer justify-between font-semibold">
                <span>{state}</span><span className="text-sm text-black/55">{list.reduce((s, r) => s + r.onboarded, 0)} signed up</span>
              </summary>
              <table className="mt-2 w-full text-sm">
                <thead className="text-left text-[11px] text-black/50"><tr><th className="font-medium">City / chapter</th><th className="pl-3 text-right font-medium">Signed up</th><th className="pl-3 text-right font-medium">Never helped</th><th className="pl-3 text-right font-medium">Last help</th></tr></thead>
                <tbody>
                  {list.sort((a, b) => b.onboarded - a.onboarded).map((r) => (
                    <tr key={r.chapter_id} className="border-t border-black/5">
                      <td className="py-1.5"><Link href={`${b}/chapter?c=${r.chapter_id}`} className="text-[#000066]">{r.city} <span className="text-black/45">({r.name})</span></Link></td>
                      <td className="pl-3 text-right">{r.onboarded}</td>
                      <td className={`pl-3 text-right ${r.never_helped ? "text-red-600" : ""}`}>{r.never_helped}</td>
                      <td className="whitespace-nowrap pl-3 text-right text-black/60">{r.last_help_on ? `${daysSince(r.last_help_on)}d ago` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          ))}
        </div>
      </section>
    </Shell>
  );
}
