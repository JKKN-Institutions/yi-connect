import { NextResponse } from "next/server";
import { findRepeats, getHcAccess, hcDb, HC_TABLE, loadChapterOptions } from "@/lib/health-card-national/server";
import { appendChange, cleanReason, NOT_KNOWN_MESSAGE } from "@/lib/health-card-national/access";
import { cleanExtras, description, normDescription, qualityChecks, specificLinks } from "@/lib/health-card-national/checks";
import { NATIONAL_FORM_ID, NATIONAL_FORM_VERSION } from "@/lib/health-card-national/national-form-2026";
import { indiaToday, toNationalAnswers, validateAnswers, type Answers } from "@/lib/health-card-national/smart-form";

/**
 * File (or, for a Chapter Chair, correct) one Health Card.
 * A plain route, not a server action, on purpose: a card saved on a phone with no
 * signal may be sent hours later, after a new version of the site went live, and
 * server-action ids change with every release. client_id makes a resend harmless.
 */
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Body = {
  client_id?: unknown;
  answers?: unknown;
  client_saved_at?: unknown;
  from_queue?: unknown;
  edit_id?: unknown;
  edit_reason?: unknown;
  extras?: unknown;
};

function cleanAnswers(raw: unknown): Answers | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Answers = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^\d{1,2}$/.test(k) || typeof v !== "string") continue;
    out[k] = v.slice(0, 5000);
  }
  return out;
}

export async function POST(req: Request) {
  const access = await getHcAccess();
  if (!access) return NextResponse.json({ ok: false, error: "Please sign in to send this card." }, { status: 401 });
  // Rule 1 (Director, 19 Dec 2026): only people Yi Connect already knows may file.
  if (access.chapters.length === 0) return NextResponse.json({ ok: false, error: NOT_KNOWN_MESSAGE }, { status: 403 });
  const { user } = access;

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false, error: "That card could not be read." }, { status: 400 });
  }
  const clientId = typeof body.client_id === "string" && UUID.test(body.client_id) ? body.client_id : null;
  const answers = cleanAnswers(body.answers);
  if (!clientId || !answers) return NextResponse.json({ ok: false, error: "That card could not be read." }, { status: 400 });

  const editId = typeof body.edit_id === "string" && UUID.test(body.edit_id) ? body.edit_id : null;
  const db = hcDb();

  let existing: { id: string; filer_email: string; filed_by: string; chapter_label: string; correction_count: number; change_log: unknown } | null = null;
  const editReason = cleanReason(body.edit_reason);
  if (editId) {
    const { data } = await db.from(HC_TABLE).select("id, filer_email, filed_by, chapter_label, correction_count, change_log").eq("id", editId).maybeSingle();
    existing = data;
    const mine = access.chairOf;
    // Fail closed: only the Chair / Co-Chair of the card's chapter, and the corrected card stays in a chapter they chair.
    if (!existing || !mine.includes(existing.chapter_label) || !mine.includes(answers["6"] ?? "")) {
      return NextResponse.json({ ok: false, error: "Only this chapter's Chair or Co-Chair can correct this card." }, { status: 403 });
    }
    // Every correction says why (Director, 19 Dec 2026).
    if (!editReason) return NextResponse.json({ ok: false, error: "Please say why you are correcting this card." }, { status: 422 });
    // The filer's own details stay as filed.
    answers["4"] = existing.filer_email;
  } else {
    // The email on a card is always the login that sent it.
    answers["4"] = user.email;
  }

  const errors = validateAnswers(answers, indiaToday());
  if (Object.keys(errors).length) {
    return NextResponse.json({ ok: false, error: "Some answers need a fix.", errors }, { status: 422 });
  }

  const chapters = await loadChapterOptions();
  const chapter = chapters.find((c) => c.label === answers["6"]);
  if (!chapter) return NextResponse.json({ ok: false, error: "Please pick your chapter from the list.", errors: { 6: "Please pick your chapter." } }, { status: 422 });

  // "Please explain" checks: warnings only, never a reason to refuse a card.
  const extras = cleanExtras(body.extras);
  const repeats = await findRepeats(answers, editId);
  const fired = qualityChecks(answers, extras, repeats).map((w) => w.id);
  const notes: Record<string, string> = {};
  for (const id of fired) if (extras.notes?.[id]) notes[id] = extras.notes[id]!;

  const row = {
    checks_fired: fired,
    check_notes: notes,
    count_method: extras.count_method ?? null,
    reach_count: extras.reach_count ? Number(extras.reach_count) : null,
    mou_strength: extras.mou_strength ? Number(extras.mou_strength) : null,
    readers: extras.readers ?? null,
    description_norm: normDescription(description(answers)) || null,
    post_links: specificLinks(answers),
    filer_name: answers["1"]!.trim(),
    filer_role: answers["2"]!,
    chapter_label: chapter.label,
    chapter_id: chapter.chapterId,
    region_label: answers["7"]!,
    activity_date: answers["5"]!,
    vertical: answers["10"]!,
    answers: toNationalAnswers(answers),
    form_id: NATIONAL_FORM_ID,
    form_version: NATIONAL_FORM_VERSION,
    updated_at: new Date().toISOString(),
  };

  if (editId && existing) {
    const now = new Date().toISOString();
    const { error } = await db
      .from(HC_TABLE)
      .update({
        ...row,
        corrected_at: now,
        corrected_by: user.id,
        corrected_reason: editReason,
        change_log: appendChange(existing.change_log, { at: now, action: "corrected", by: user.id, by_email: user.email, reason: editReason }),
        correction_count: (existing.correction_count ?? 0) + 1,
        salesforce_sync_status: "pending",
      })
      .eq("id", editId);
    if (error) return NextResponse.json({ ok: false, error: "The correction could not be saved. Please try again." }, { status: 500 });
    return NextResponse.json({ ok: true, id: editId, corrected: true });
  }

  const savedAt = typeof body.client_saved_at === "string" && !Number.isNaN(Date.parse(body.client_saved_at)) ? body.client_saved_at : null;
  const { error } = await db.from(HC_TABLE).upsert(
    {
      ...row,
      client_id: clientId,
      filed_by: user.id,
      filer_email: user.email,
      client_saved_at: savedAt,
      sent_late_offline: body.from_queue === true,
    },
    { onConflict: "client_id", ignoreDuplicates: true }
  );
  if (error) return NextResponse.json({ ok: false, error: "The card could not be saved. It is kept on your phone; we will try again." }, { status: 500 });

  const { data: saved } = await db.from(HC_TABLE).select("id, filed_by").eq("client_id", clientId).maybeSingle();
  if (!saved || saved.filed_by !== user.id) {
    return NextResponse.json({ ok: false, error: "The card could not be saved. Please try again." }, { status: 409 });
  }
  return NextResponse.json({ ok: true, id: saved.id });
}
