import Link from "next/link";
import { StageChip } from "./Shell";
import { daysSince, type EntRow } from "@/lib/rural/data";
import { rupees } from "@/lib/rural/constants";

export function EntCard({ e, photo, base, chapterName }: { e: EntRow; photo?: string; base: string; chapterName?: string }) {
  const d = daysSince(e.last_help_on);
  const help = d == null ? <span className="text-red-600">No help logged yet</span>
    : d > 30 ? <span className="text-red-600">Last help {d} days ago</span>
    : <span className="text-[#229434]">Last help {d === 0 ? "today" : `${d} days ago`}</span>;
  return (
    <Link href={`${base}/e/${e.id}`} className="card flex items-center gap-3 p-3 active:bg-black/5">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
      ) : (
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#000066]/10 text-lg font-bold text-[#000066]">{e.full_name.charAt(0)}</div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2"><span className="truncate font-semibold">{e.full_name}</span><StageChip stage={e.stage} /></div>
        <div className="truncate text-xs text-black/55">{e.ri_code} · {e.business_name || e.business_type}{chapterName ? ` · ${chapterName}` : ""}</div>
        <div className="text-xs">{help}{e.latest_income != null && <span className="text-black/50"> · {rupees(e.latest_income)}/month</span>}</div>
      </div>
    </Link>
  );
}
