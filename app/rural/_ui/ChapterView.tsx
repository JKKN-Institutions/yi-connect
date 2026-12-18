import Link from "next/link";
import { canSeeChapter, type RuralViewer } from "@/lib/rural/access";
import { daysSince, isGap, listEntrepreneurs } from "@/lib/rural/data";
import { signedUrls } from "@/lib/rural/media";
import { GAP_DAYS, rupees } from "@/lib/rural/constants";
import { NoAccess, Shell, Stat } from "./Shell";
import { EntCard } from "./EntCard";
import { AppCard } from "./AppCard";

export async function ChapterView({ v, c, q, due }: { v: RuralViewer; c?: string; q?: string; due?: boolean }) {
  const b = v.base;
  let chapter = v.chapters.find((x) => x.id === c);
  if (c && !chapter) {
    return v.national
      ? <NoAccess title="Chapter not found" reason="We could not find that chapter. The link may be old or mistyped." />
      : <NoAccess reason="This chapter is not yours. Only its own chapter and the national RI team can open its list." />;
  }
  if (!chapter && !v.national && v.chapters.length === 1) chapter = v.chapters[0];
  if (!chapter) {
    return (
      <Shell v={v}>
        <h1 className="mb-3 text-xl font-black text-[#000066]">Pick a chapter</h1>
        <div className="grid gap-2">
          {v.chapters.map((ch) => (
            <Link key={ch.id} href={`${b}/chapter?c=${ch.id}`} className="card flex justify-between p-3">
              <span className="font-semibold">{ch.name}</span><span className="text-sm text-black/50">{[ch.city, ch.state].filter(Boolean).join(", ")}</span>
            </Link>
          ))}
        </div>
      </Shell>
    );
  }
  if (!canSeeChapter(v, chapter.id)) return <NoAccess reason="This chapter is not yours." />;

  const all = await listEntrepreneurs(v.demo, [chapter.id]);
  const needle = (q ?? "").trim().toLowerCase();
  const rows = needle ? all.filter((e) => [e.full_name, e.ri_code, e.business_name, e.village, e.business_type].join(" ").toLowerCase().includes(needle)) : all;
  const gaps = all.filter(isGap);
  // ?due=1 comes from the weekly reminder: it counts only people signed up 30+ days ago.
  const shownGaps = due ? gaps.filter((e) => (daysSince(e.created_at) ?? 0) >= GAP_DAYS) : gaps;
  const photos = await signedUrls(all.map((e) => e.photo_path));
  const tracked = all.filter((e) => e.start_monthly_income != null && e.latest_income != null);
  const uplift = tracked.reduce((s, e) => s + (e.latest_income! - e.start_monthly_income!), 0);
  const many = v.national || v.chapters.length > 1;

  return (
    <Shell v={v} back={many ? { href: `${b}/chapter`, label: "All chapters" } : undefined}>
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-[#000066]">{chapter.name} chapter</h1>
          <p className="text-sm text-black/55">{[chapter.city, chapter.state].filter(Boolean).join(", ")}</p>
        </div>
        {!v.demo && <Link href={`${b}/new?c=${chapter.id}`} className="btn btn-primary text-sm">➕ Sign up entrepreneur</Link>}
      </div>
      {!v.demo && <AppCard />}
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Signed up" value={all.length} />
        <Stat label={`Need help (>${GAP_DAYS} days)`} value={gaps.length} tone={gaps.length ? "red" : "green"} />
        <Stat label="Monthly income added" value={rupees(uplift)} tone="green" sub={`${tracked.length} tracked`} />
      </div>
      {gaps.length > 0 && (
        <section id="needs-attention" className="mt-5">
          <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-red-600">Needs attention</h2>
          <p className="mb-2 text-xs text-black/55">No help logged in the last {GAP_DAYS} days. Tap one and log what you did, or plan the next step.</p>
          {due && shownGaps.length < gaps.length && (
            <p className="mb-2 text-xs text-black/55">Showing the {shownGaps.length} from your reminder (signed up {GAP_DAYS}+ days ago). <Link href={`${b}/chapter?c=${chapter.id}`} className="underline">Show all {gaps.length}</Link></p>
          )}
          <div className="grid gap-2">{shownGaps.map((e) => <EntCard key={e.id} e={e} base={b} photo={photos[e.photo_path ?? ""]} />)}</div>
        </section>
      )}
      <section className="mt-5">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#000066]">All entrepreneurs ({all.length})</h2>
        <form className="mb-2">
          <input type="hidden" name="c" value={chapter.id} />
          <input name="q" defaultValue={q} placeholder="Search name, ID, village, business" className="field" />
        </form>
        <div className="grid gap-2">
          {rows.map((e) => <EntCard key={e.id} e={e} base={b} photo={photos[e.photo_path ?? ""]} />)}
          {rows.length === 0 && <p className="card p-4 text-sm text-black/60">{all.length ? "No one matches that search." : v.demo ? "No demo entrepreneurs in this chapter." : "No entrepreneurs signed up yet. Tap “Sign up entrepreneur” to add the first one."}</p>}
        </div>
      </section>
    </Shell>
  );
}
