import { NextResponse } from "next/server";
import { getHcUser, hcDb, HC_TABLE } from "@/lib/health-card-national/server";

/**
 * Cards already filed for the same chapter, date and vertical (not removed).
 * Only the filer's name and time come back: enough for "This looks already filed by X".
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getHcUser();
  if (!user) return NextResponse.json({ ok: false, matches: [] }, { status: 401 });
  const p = new URL(req.url).searchParams;
  const chapter = p.get("chapter") ?? "", date = p.get("date") ?? "", vertical = p.get("vertical") ?? "";
  const exclude = p.get("exclude");
  if (!chapter || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !vertical) return NextResponse.json({ ok: true, matches: [] });
  let q = hcDb()
    .from(HC_TABLE)
    .select("id, filer_name, filed_at")
    .eq("chapter_label", chapter)
    .eq("activity_date", date)
    .eq("vertical", vertical)
    .eq("is_removed", false)
    .order("filed_at", { ascending: false })
    .limit(5);
  if (exclude && /^[0-9a-f-]{36}$/i.test(exclude)) q = q.neq("id", exclude);
  const { data, error } = await q;
  if (error) return NextResponse.json({ ok: false, matches: [] }, { status: 500 });
  return NextResponse.json({ ok: true, matches: (data ?? []).map((r) => ({ name: r.filer_name, filedAt: r.filed_at })) });
}
