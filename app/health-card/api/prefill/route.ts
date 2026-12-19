import { NextResponse } from "next/server";
import { getHcUser } from "@/lib/health-card-national/server";
import { loadPrefill } from "@/lib/health-card-national/prefill-server";
import { EMPTY_PREFILL } from "@/lib/health-card-national/prefill";
import { nationalQuestion } from "@/lib/health-card-national/smart-form";

/**
 * Read-only: what the form may offer a signed-in filer for one chapter ("File like last
 * time", name chips, Yi Connect events near the date). Nothing is written. POST, like
 * /health-card/api/check, so nothing sits in a URL.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await getHcUser();
  if (!user) return NextResponse.json({ ok: false, ...EMPTY_PREFILL }, { status: 401 });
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
    return NextResponse.json({ ok: true, ...(await loadPrefill(chapter, date)) });
  } catch {
    return NextResponse.json({ ok: false, ...EMPTY_PREFILL }, { status: 500 });
  }
}
