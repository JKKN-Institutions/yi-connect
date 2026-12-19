import { NextResponse } from "next/server";
import { findRepeats, getHcAccess, hcDb, HC_TABLE } from "@/lib/health-card-national/server";

/**
 * Read-only look-ups for the form's warnings (nothing is written):
 *  - matches: cards for the same chapter + date + vertical ("This looks already filed by X")
 *  - repeats: same chapter + date + description, or the same post / photo link on another date
 * Only filer names and dates come back. POST so the description never sits in a URL.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const access = await getHcAccess();
  if (!access) return NextResponse.json({ ok: false, matches: [], repeats: [] }, { status: 401 });
  // Only people Yi Connect knows may file, so only they get look-ups.
  if (access.chapters.length === 0) return NextResponse.json({ ok: false, matches: [], repeats: [] }, { status: 403 });
  let body: { answers?: unknown; exclude?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, matches: [], repeats: [] }, { status: 400 });
  }
  const a: Record<string, string> = {};
  if (body.answers && typeof body.answers === "object") {
    for (const [k, v] of Object.entries(body.answers as Record<string, unknown>)) if (/^\d{1,2}$/.test(k) && typeof v === "string") a[k] = v.slice(0, 5000);
  }
  const exclude = typeof body.exclude === "string" && /^[0-9a-f-]{36}$/i.test(body.exclude) ? body.exclude : null;
  const chapter = a["6"] ?? "", date = a["5"] ?? "", vertical = a["10"] ?? "";

  let matches: Array<{ name: string; filedAt: string }> = [];
  if (chapter && /^\d{4}-\d{2}-\d{2}$/.test(date) && vertical) {
    let q = hcDb()
      .from(HC_TABLE)
      .select("id, filer_name, filed_at")
      .eq("chapter_label", chapter)
      .eq("activity_date", date)
      .eq("vertical", vertical)
      .eq("is_removed", false)
      .order("filed_at", { ascending: false })
      .limit(5);
    if (exclude) q = q.neq("id", exclude);
    const { data } = await q;
    matches = (data ?? []).map((r) => ({ name: r.filer_name, filedAt: r.filed_at }));
  }
  const repeats = await findRepeats(a, exclude);
  return NextResponse.json({ ok: true, matches, repeats });
}
