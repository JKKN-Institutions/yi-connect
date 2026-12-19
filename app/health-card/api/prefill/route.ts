import { NextResponse } from "next/server";
import { getHcAccess } from "@/lib/health-card-national/server";
import { NOT_KNOWN_MESSAGE, memoryAllowed } from "@/lib/health-card-national/access";
import { loadPrefill } from "@/lib/health-card-national/prefill-server";
import { EMPTY_PREFILL } from "@/lib/health-card-national/prefill";
import { nationalQuestion } from "@/lib/health-card-national/smart-form";

/**
 * Read-only: what the form may offer a signed-in filer for one chapter ("File like last
 * time", name chips, Yi Connect events near the date). Nothing is written. POST, like
 * /health-card/api/check, so nothing sits in a URL.
 * A chapter's memory goes ONLY to filers of that chapter (Director, 19 Dec 2026): anyone
 * else gets the same empty offers a new chapter gets, not an error.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const access = await getHcAccess();
  if (!access) return NextResponse.json({ ok: false, ...EMPTY_PREFILL }, { status: 401 });
  if (access.chapters.length === 0) return NextResponse.json({ ok: false, error: NOT_KNOWN_MESSAGE, ...EMPTY_PREFILL }, { status: 403 });
  let body: { chapter?: unknown; date?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, ...EMPTY_PREFILL }, { status: 400 });
  }
  const chapter = typeof body.chapter === "string" ? body.chapter : "";
  const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : "";
  if (!nationalQuestion(6).choices.includes(chapter) || !date) return NextResponse.json({ ok: false, ...EMPTY_PREFILL }, { status: 400 });
  try {
    if (!memoryAllowed(access.chapters, chapter)) return NextResponse.json({ ok: true, ...EMPTY_PREFILL });
    return NextResponse.json({ ok: true, ...(await loadPrefill(chapter, date, access.chapters)) });
  } catch {
    return NextResponse.json({ ok: false, ...EMPTY_PREFILL }, { status: 500 });
  }
}
