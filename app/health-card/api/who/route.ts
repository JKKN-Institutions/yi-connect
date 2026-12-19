import { NextResponse } from "next/server";
import { hcDb } from "@/lib/health-card-national/server";
import { NOT_KNOWN_MESSAGE, filerChapters } from "@/lib/health-card-national/access";
import { nationalQuestion } from "@/lib/health-card-national/smart-form";
import { withinValidityWindow } from "@/lib/yi/auth/yi-directory-roles";

/**
 * READ-ONLY. Before a sign-in code is emailed: is this email a yi_directory person with
 * an active chapter role (access.ts filerChapters)? Only "known: yes / no" comes back,
 * never a name or a chapter. Known: the sign-in may make a first login. Not known: the
 * sign-in only reaches an email that already has a login (shouldCreateUser false), so no
 * login is ever made for an unknown email. The real gate is on the server after sign-in
 * (getHcAccess). POST so the address never sits in a URL.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let email = "";
  try {
    const body = (await req.json()) as { email?: unknown };
    email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  } catch {
    /* falls through to the bad-request reply */
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ ok: false, known: false, error: "Please type a full email address." }, { status: 400 });
  }
  try {
    const dir = hcDb().schema("yi_directory");
    const { data: people } = await dir.from("people").select("id, is_active").ilike("email", email.replace(/[%_\\]/g, "\\$&")).limit(5);
    const ids = ((people ?? []) as Array<{ id: string; is_active: boolean | null }>).filter((p) => p.is_active !== false).map((p) => p.id);
    let known = false;
    if (ids.length) {
      const { data: roles } = await dir.from("role_assignments").select("app, role, yi_chapter, is_active, valid_from, valid_until").in("person_id", ids);
      const live = ((roles ?? []) as Array<{ app: string; role: string; yi_chapter: string | null; is_active: boolean | null; valid_from: string | null; valid_until: string | null }>).map((r) => ({
        app: r.app,
        role: r.role,
        yi_chapter: r.yi_chapter,
        is_active: !!r.is_active && withinValidityWindow(r.valid_from, r.valid_until),
      }));
      known = filerChapters({ personId: ids[0], name: "", roles: live }, nationalQuestion(6).choices).length > 0;
    }
    return NextResponse.json(known ? { ok: true, known: true } : { ok: true, known: false, error: NOT_KNOWN_MESSAGE });
  } catch {
    return NextResponse.json({ ok: false, known: false, error: "We couldn't check just now. Please try again in a minute." }, { status: 500 });
  }
}
