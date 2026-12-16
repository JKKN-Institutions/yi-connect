import Link from "next/link";
import type { RuralViewer } from "@/lib/rural/access";
import { chapterTotals } from "@/lib/rural/data";
import { rupees } from "@/lib/rural/constants";

// Totals only. Safe for a projector at GC: no names, no single person's income.
export async function StageView({ v }: { v: RuralViewer }) {
  const totals = await chapterTotals(v.demo);
  const active = totals.filter((t) => t.onboarded > 0);
  const onboarded = totals.reduce((s, t) => s + t.onboarded, 0);
  const help = totals.reduce((s, t) => s + t.help_count, 0);
  const growing = totals.reduce((s, t) => s + t.growing_or_scaling, 0);
  const added = totals.reduce((s, t) => s + t.uplift, 0);
  const top = [...active].sort((a, b) => b.onboarded - a.onboarded).slice(0, 5);
  return (
    <div className="min-h-dvh bg-[#000066] p-6 text-white sm:p-12">
      {v.demo && <div className="mb-4 rounded-full bg-[#FD7215] px-4 py-1 text-center text-sm font-bold" data-demo-banner>DEMO · made-up numbers</div>}
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-[#FD7215] text-xl font-black">Yi</span>
            <div><div className="text-lg font-bold">Young Indians · Rural Initiatives</div><div className="text-sm text-white/60">One Bharat, One Spirit</div></div>
          </div>
          <Link href={v.national ? `${v.base}/national` : `${v.base}/chapter`} className="text-sm text-white/50 underline">Exit</Link>
        </div>
        <div className="mt-10 text-center">
          <div className="text-[18vw] font-black leading-none text-[#FD7215] sm:text-[11rem]">{onboarded.toLocaleString("en-IN")}</div>
          <div className="text-2xl font-bold sm:text-4xl">rural entrepreneurs supported</div>
          <div className="mt-2 text-lg text-white/70">by {active.length} Yi chapters across {new Set(active.map((t) => t.state)).size} states</div>
        </div>
        <div className="mt-10 grid grid-cols-1 gap-4 text-center sm:grid-cols-3">
          <div className="rounded-2xl bg-white/10 p-6"><div className="text-5xl font-black text-[#229434]">{help.toLocaleString("en-IN")}</div><div className="mt-1 text-white/80">times we stepped in to help</div></div>
          <div className="rounded-2xl bg-white/10 p-6"><div className="text-5xl font-black text-[#229434]">{growing.toLocaleString("en-IN")}</div><div className="mt-1 text-white/80">now growing or scaling</div></div>
          <div className="rounded-2xl bg-white/10 p-6"><div className="text-5xl font-black text-[#229434]">{rupees(added)}</div><div className="mt-1 text-white/80">more income every month</div></div>
        </div>
        {top.length > 0 && (
          <div className="mt-10">
            <div className="mb-3 text-center text-sm font-bold uppercase tracking-widest text-white/60">Leading chapters</div>
            <div className="flex flex-wrap justify-center gap-3">
              {top.map((t, i) => (
                <div key={t.chapter_id} className={`rounded-full px-5 py-2 text-lg font-bold ${i === 0 ? "bg-[#FD7215]" : "bg-white/10"}`}>{i + 1}. {t.name} · {t.onboarded}</div>
              ))}
            </div>
          </div>
        )}
        <div className="mt-12 h-1.5 rounded-full bg-gradient-to-r from-[#FD7215] via-white to-[#229434]" />
      </div>
    </div>
  );
}
