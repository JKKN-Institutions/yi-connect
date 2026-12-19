import { NextResponse } from "next/server";
import { getHcAccess, hcDb, HC_TABLE } from "@/lib/health-card-national/server";
import { appendChange, cleanReason, reasonRequired } from "@/lib/health-card-national/access";

/**
 * Chapter Chair / Co-Chair takes a card out of the count, or puts it back. Soft: the row
 * stays, flagged. Every remove / put back is added to the card's change_log: who, when, why.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const access = await getHcAccess();
  if (!access) return NextResponse.json({ ok: false, error: "Please sign in." }, { status: 401 });
  let body: { id?: unknown; reason?: unknown; restore?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  }
  const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  const reason = cleanReason(body.reason);
  const restore = body.restore === true;
  if (!id) return NextResponse.json({ ok: false, error: "Bad request." }, { status: 400 });
  if (reasonRequired(restore ? "put_back" : "removed") && !reason) return NextResponse.json({ ok: false, error: "Please say why it is removed." }, { status: 422 });

  const db = hcDb();
  const { data: card } = await db.from(HC_TABLE).select("id, chapter_label, change_log").eq("id", id).maybeSingle();
  const mine = access.chairOf;
  if (!card || !mine.includes(card.chapter_label)) {
    return NextResponse.json({ ok: false, error: "Only this chapter's Chair or Co-Chair can remove this card." }, { status: 403 });
  }
  const { user } = access;
  const now = new Date().toISOString();
  const change_log = appendChange(card.change_log, { at: now, action: restore ? "put_back" : "removed", by: user.id, by_email: user.email, reason });
  const patch = restore
    ? { is_removed: false, removed_at: null, removed_by: null, removed_reason: null, change_log, updated_at: now }
    : { is_removed: true, removed_at: now, removed_by: user.id, removed_reason: reason, change_log, updated_at: now };
  const { error } = await db.from(HC_TABLE).update(patch).eq("id", id);
  if (error) return NextResponse.json({ ok: false, error: "Could not save. Please try again." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
