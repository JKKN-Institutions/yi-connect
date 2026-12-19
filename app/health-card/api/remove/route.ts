import { NextResponse } from "next/server";
import { chairChapterLabels, getHcUser, hcDb, HC_TABLE } from "@/lib/health-card-national/server";

/** Chapter Chair / Co-Chair takes a card out of the count. Soft: the row stays, flagged. */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await getHcUser();
  if (!user) return NextResponse.json({ ok: false, error: "Please sign in." }, { status: 401 });
  let body: { id?: unknown; reason?: unknown; restore?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  const restore = body.restore === true;
  if (!id) return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  if (!restore && !reason) return NextResponse.json({ ok: false, error: "Please say why it is removed." }, { status: 422 });

  const db = hcDb();
  const { data: card } = await db.from(HC_TABLE).select("id, chapter_label").eq("id", id).maybeSingle();
  const mine = await chairChapterLabels();
  if (!card || !mine.includes(card.chapter_label)) {
    return NextResponse.json({ ok: false, error: "Only this chapter's Chair or Co-Chair can remove this card." }, { status: 403 });
  }
  const now = new Date().toISOString();
  const patch = restore
    ? { is_removed: false, removed_at: null, removed_by: null, removed_reason: null, updated_at: now }
    : { is_removed: true, removed_at: now, removed_by: user.id, removed_reason: reason, updated_at: now };
  const { error } = await db.from(HC_TABLE).update(patch).eq("id", id);
  if (error) return NextResponse.json({ ok: false, error: "Could not save. Please try again." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
