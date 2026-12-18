import Link from "next/link";
import { canSeeChapter, type RuralViewer } from "@/lib/rural/access";
import { getEntrepreneur } from "@/lib/rural/data";
import { riDb } from "@/lib/rural/db";
import { signedUrls } from "@/lib/rural/media";
import { helpKind, rupees, STAGES, stageLabel } from "@/lib/rural/constants";
import { NoAccess, Shell, StageChip } from "./Shell";
import { ClearDraft } from "./Draft";

const fmt = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const fmtMonth = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { month: "short", year: "numeric" });

/** Load one entrepreneur the viewer may open, or the explicit denial to show instead. */
export async function loadFor(v: RuralViewer, id: string) {
  const e = await getEntrepreneur(v.demo, id);
  if (!e) return { deny: <NoAccess title="Not found" reason="We could not find that entrepreneur. The link may be old or mistyped." /> } as const;
  if (!canSeeChapter(v, e.chapter_id)) return { deny: <NoAccess reason="This entrepreneur belongs to another chapter. Only their own chapter and the national RI team can open their details." /> } as const;
  const chapter = v.chapters.find((c) => c.id === e.chapter_id)!;
  return { e, chapter } as const;
}

export async function EntrepreneurView({ v, id, sp }: { v: RuralViewer; id: string; sp: { new?: string; saved?: string } }) {
  const r = await loadFor(v, id);
  if ("deny" in r) return r.deny;
  const { e, chapter } = r;
  const b = v.base;
  const [{ data: helps }, { data: incomes }] = await Promise.all([
    riDb().from("ri_help_logs").select("id, kind, title, note, happened_on, people_count, photo_path, stage_after, logged_by_name").eq("entrepreneur_id", e.id).order("happened_on", { ascending: false }).order("created_at", { ascending: false }),
    riDb().from("ri_income_entries").select("month, amount").eq("entrepreneur_id", e.id).order("month", { ascending: true }),
  ]);
  const urls = await signedUrls([e.photo_path, e.logo_path, ...(helps ?? []).map((h) => h.photo_path)]);
  const latest = incomes?.at(-1)?.amount ?? null;
  const start = e.start_monthly_income as number | null;
  const maxInc = Math.max(1, start ?? 0, ...(incomes ?? []).map((i) => i.amount));
  const stageIdx = STAGES.findIndex((s) => s.key === e.stage);

  return (
    <Shell v={v} back={{ href: `${b}/chapter?c=${e.chapter_id}`, label: `${chapter.name} chapter` }}>
      {(sp.new || sp.saved) && <ClearDraft keys={sp.new ? ["new"] : [`log-${e.id}`]} />}
      {sp.new && (
        <div className="mb-3 rounded-2xl bg-[#229434] p-4 text-white">
          <div className="text-sm">Signed up. Their Yi RI ID is</div>
          <div className="text-3xl font-black tracking-wide">{e.ri_code}</div>
          <div className="text-sm text-white/85">Write it on their file. Next: log the first help you give.</div>
        </div>
      )}
      {sp.saved && <div className="mb-3 rounded-xl bg-[#229434]/10 p-3 text-sm font-medium text-[#229434]">Saved.</div>}

      <div className="card flex gap-4 p-4">
        {urls[e.photo_path ?? ""] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={urls[e.photo_path]} alt="" className="h-20 w-20 rounded-2xl object-cover" />
        ) : (
          <div className="grid h-20 w-20 place-items-center rounded-2xl bg-[#000066]/10 text-3xl font-black text-[#000066]">{e.full_name.charAt(0)}</div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold tracking-wider text-[#FD7215]">{e.ri_code}</div>
          <h1 className="text-xl font-black leading-tight text-[#000066]">{e.full_name}</h1>
          <div className="text-sm text-black/60">{e.business_name || e.business_type}{e.business_name ? ` · ${e.business_type}` : ""}</div>
          <div className="text-xs text-black/50">{[e.village, e.district, e.state].filter(Boolean).join(", ")}</div>
          {!v.demo && <div className="mt-2 flex flex-wrap gap-2 text-xs">
            <a href={`tel:+91${e.phone}`} className="chip bg-[#000066]/10 text-[#000066]">📞 Call</a>
            {e.whatsapp && <a href={`https://wa.me/91${e.whatsapp}`} className="chip bg-[#229434]/15 text-[#229434]">WhatsApp</a>}
            {e.email && <a href={`mailto:${e.email}`} className="chip bg-black/5 text-black/70">Email</a>}
          </div>}
        </div>
        {urls[e.logo_path ?? ""] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={urls[e.logo_path]} alt="Business logo" className="h-12 w-12 rounded-lg object-contain ring-1 ring-black/10" />
        )}
      </div>

      <div className="card mt-3 p-4">
        <div className="mb-2 flex items-center justify-between"><span className="text-sm font-bold text-[#000066]">Stage</span><StageChip stage={e.stage} /></div>
        <div className="grid grid-cols-4 gap-1">
          {STAGES.map((s, i) => (
            <div key={s.key} className="text-center">
              <div className={`h-2 rounded-full ${i <= stageIdx ? "bg-[#FD7215]" : "bg-black/10"}`} />
              <div className={`mt-1 text-[11px] ${i === stageIdx ? "font-bold text-[#000066]" : "text-black/50"}`}>{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      {v.demo ? (
        <p className="card mt-3 p-3 text-center text-sm text-black/60">Demo is read only. Signed-in chapters log help and income here.</p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link href={`${b}/e/${e.id}/log`} className="btn btn-primary">✍️ Log help</Link>
          <Link href={`${b}/e/${e.id}/income`} className="btn btn-ghost">₹ Add income</Link>
        </div>
      )}

      <section className="card mt-3 p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-bold text-[#000066]">Income per month</h2>
          {start != null && latest != null && (
            <span className={`text-sm font-bold ${latest >= start ? "text-[#229434]" : "text-red-600"}`}>
              {rupees(start)} → {rupees(latest)}{start > 0 ? ` (${(latest / start).toFixed(1)}×)` : ""}
            </span>
          )}
        </div>
        {start != null && (
          <div className="mb-1 flex items-center gap-2 text-xs">
            <span className="w-16 text-black/50">At sign-up</span>
            <div className="h-3 flex-1 rounded bg-black/5"><div className="h-3 rounded bg-[#000066]/40" style={{ width: `${(start / maxInc) * 100}%` }} /></div>
            <span className="w-16 text-right">{rupees(start)}</span>
          </div>
        )}
        {(incomes ?? []).map((i) => (
          <div key={i.month} className="mb-1 flex items-center gap-2 text-xs">
            <span className="w-16 text-black/50">{fmtMonth(i.month)}</span>
            <div className="h-3 flex-1 rounded bg-black/5"><div className="h-3 rounded bg-[#229434]" style={{ width: `${(i.amount / maxInc) * 100}%` }} /></div>
            <span className="w-16 text-right">{rupees(i.amount)}</span>
          </div>
        ))}
        {!incomes?.length && <p className="text-sm text-black/55">No monthly income added yet.</p>}
      </section>

      <section className="mt-4">
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#000066]">Help timeline ({helps?.length ?? 0})</h2>
        {!helps?.length && <p className="card p-4 text-sm text-red-600">No help logged yet. This entrepreneur shows as a gap to the national team until something is logged.</p>}
        <ol className="relative space-y-3 border-l-2 border-[#FD7215]/30 pl-4">
          {(helps ?? []).map((h) => {
            const k = helpKind(h.kind);
            return (
              <li key={h.id} className="card relative p-3">
                <span className="absolute -left-[27px] top-3 grid h-5 w-5 place-items-center rounded-full bg-[#FD7215] text-[10px] text-white">●</span>
                <div className="text-xs text-black/50">{fmt(h.happened_on)} · {k.icon} {k.label}</div>
                <div className="font-semibold">{h.title}</div>
                {h.note && <p className="mt-1 text-sm text-black/70">{h.note}</p>}
                <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-black/50">
                  {h.people_count ? <span>👥 {h.people_count} attended</span> : null}
                  {h.stage_after && <span>Moved to {stageLabel(h.stage_after)}</span>}
                  {h.logged_by_name && <span>Logged by {h.logged_by_name}</span>}
                </div>
                {urls[h.photo_path ?? ""] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={urls[h.photo_path!]} alt="" className="mt-2 max-h-48 rounded-xl object-cover" />
                )}
              </li>
            );
          })}
          <li className="card p-3 text-sm text-black/60">
            <span className="absolute -left-[27px]" />Signed up {fmt(String(e.created_at).slice(0, 10))}
            {start != null && <> · income then {rupees(start)}/month</>}
          </li>
        </ol>
      </section>
    </Shell>
  );
}
