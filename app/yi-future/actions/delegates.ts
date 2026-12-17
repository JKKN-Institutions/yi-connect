"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, createServiceClient } from "@/lib/yi-future/supabase/server";
import { generateAccessCode } from "@/lib/yi-future/access-code";
import type { ActionResult } from "./editions";
import {
  requireFutureAdmin,
  requireChapterAdmin,
  resolveFutureAccessOrNull,
} from "@/lib/yi-future/auth/require-access";
import { safeError } from "@/lib/yi-future/db-error";
import { getChapterContext } from "@/lib/yi-future/chapter-context";

async function requireAuth(): Promise<void> {
  await requireFutureAdmin();
}

/**
 * Chapter-scoped gate for takeover-grade actions (regenerate access code,
 * delete) — a chair of chapter A must not act on chapter B's delegate. Looks
 * up the target delegate's chapter, then requires admin of THAT chapter (or
 * national). Fails closed: a delegate with no chapter resolves to null → deny.
 */
async function requireDelegateChapterAdmin(id: string): Promise<void> {
  const svc = await createServiceClient();
  const { data } = await svc
    .schema("future")
    .from("delegates")
    .select("chapter_id")
    .eq("id", id)
    .maybeSingle();
  await requireChapterAdmin(
    (data as { chapter_id: string | null } | null)?.chapter_id ?? null
  );
}

async function uniqueAccessCode(
  svc: Awaited<ReturnType<typeof createServiceClient>>
): Promise<string> {
  for (let i = 0; i < 25; i++) {
    const code = generateAccessCode();
    const { data } = await svc
      .schema("future")
      .from("delegates")
      .select("id")
      .eq("access_code", code)
      .maybeSingle();
    if (!data) return code;
  }
  throw new Error("Could not allocate a unique access code after 25 tries.");
}

// ─── CREATE DELEGATE ────────────────────────────────────────────────
export async function createDelegate(
  input: { chapterId: string; editionId: string },
  formData: FormData
): Promise<ActionResult> {
  // Scope to the chapter the delegate is being created in — a chair of
  // chapter A must not create delegates under chapter B.
  await requireChapterAdmin(input.chapterId);
  const full_name = String(formData.get("full_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim() || null;
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const age_raw = String(formData.get("age") ?? "").trim();
  const age = age_raw ? Number(age_raw) : null;
  const course = String(formData.get("course") ?? "").trim() || null;
  const year_raw = String(formData.get("year_of_study") ?? "").trim();
  const year_of_study = year_raw ? Number(year_raw) : null;
  const college_id = String(formData.get("college_id") ?? "").trim() || null;
  const home_state = String(formData.get("home_state") ?? "").trim() || null;

  if (!full_name) return { ok: false, error: "Full name is required." };

  const svc = await createServiceClient();
  const access_code = await uniqueAccessCode(svc);

  const { error } = await svc
    .schema("future")
    .from("delegates")
    .insert({
      chapter_id: input.chapterId,
      edition_id: input.editionId,
      full_name,
      email,
      phone,
      age,
      course,
      year_of_study,
      college_id,
      home_state,
      access_code,
      is_active: true,
    });
  if (error) return { ok: false, error: safeError(error.message, "delegates.createDelegate") };

  // Create Supabase Auth account (email-only, no password — admin can set later)
  if (email) {
    const { data: authData } = await svc.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name, role: "delegate" },
    });
    // Ignore errors — auth account is optional for admin-created delegates

    // Upsert yi_directory.people — cross-app identity bridge
    await svc
      .schema("yi_directory" as "public")
      .from("people")
      .upsert(
        {
          user_id: authData?.user?.id ?? null,
          full_name,
          email,
          phone: phone || null,
          is_active: true,
        } as never,
        { onConflict: "email" }
      );
  }

  revalidatePath("/yi-future/chapter/delegates");
  revalidatePath("/yi-future/chapter/teams");
  redirect("/yi-future/chapter/delegates");
}

// ─── UPDATE DELEGATE ────────────────────────────────────────────────
export async function updateDelegate(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  await requireDelegateChapterAdmin(id);
  const full_name = String(formData.get("full_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim() || null;
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const age_raw = String(formData.get("age") ?? "").trim();
  const age = age_raw ? Number(age_raw) : null;
  const course = String(formData.get("course") ?? "").trim() || null;
  const year_raw = String(formData.get("year_of_study") ?? "").trim();
  const year_of_study = year_raw ? Number(year_raw) : null;
  const college_id = String(formData.get("college_id") ?? "").trim() || null;
  const home_state = String(formData.get("home_state") ?? "").trim() || null;

  if (!full_name) return { ok: false, error: "Full name is required." };

  const svc = await createServiceClient();
  const { error } = await svc
    .schema("future")
    .from("delegates")
    .update({
      full_name,
      email,
      phone,
      age,
      course,
      year_of_study,
      college_id,
      home_state,
    })
    .eq("id", id);
  if (error) return { ok: false, error: safeError(error.message, "delegates.updateDelegate") };

  revalidatePath("/yi-future/chapter/delegates");
  redirect("/yi-future/chapter/delegates");
}

// ─── REGENERATE ACCESS CODE ─────────────────────────────────────────
export async function regenerateAccessCode(id: string): Promise<ActionResult> {
  await requireDelegateChapterAdmin(id);
  const svc = await createServiceClient();
  const access_code = await uniqueAccessCode(svc);
  const { error } = await svc
    .schema("future")
    .from("delegates")
    .update({ access_code })
    .eq("id", id);
  if (error) return { ok: false, error: safeError(error.message, "delegates.regenerateAccessCode") };
  revalidatePath("/yi-future/chapter/delegates");
  return { ok: true, message: `New code: ${access_code}` };
}

// ─── LOOK UP ONE DELEGATE'S ACCESS CODE (chapter admin / national) ──
// Future 6.0: the email carrying the code never reached 9,233 learners
// (email quota), so a chapter admin reads the code out to the learner. One
// code per call, scope-checked here; never returns codes in bulk. Returns an
// explicit error instead of redirecting so the table row can show it.
export async function revealDelegateAccessCode(
  id: string
): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  if (!id) return { ok: false, error: "No delegate selected." };
  const access = await resolveFutureAccessOrNull();
  // Same gate the Delegates page itself uses (core-team seat, or a platform
  // admin switched into this chapter). Re-checked on every call; fail closed.
  const ctx = await getChapterContext();
  if (!access && !ctx) {
    return { ok: false, error: "Please sign in again to see access codes." };
  }
  const svc = await createServiceClient();
  const { data, error } = await svc
    .schema("future")
    .from("delegates")
    .select("chapter_id, access_code")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    return { ok: false, error: safeError(error.message, "delegates.revealDelegateAccessCode") };
  }
  const row = data as { chapter_id: string | null; access_code: string | null } | null;
  if (!row) return { ok: false, error: "Delegate not found." };
  // Fail closed: a non-national admin needs a non-null chapter that is theirs.
  const allowed =
    access?.isNational === true ||
    (row.chapter_id !== null &&
      ((access?.chapterIds.includes(row.chapter_id) ?? false) ||
        ctx?.chapterId === row.chapter_id));
  if (!allowed) {
    return {
      ok: false,
      error: "You can only see access codes for delegates of your own chapter.",
    };
  }
  if (!row.access_code) {
    return { ok: false, error: "This delegate has no access code yet. Use Regen code." };
  }
  return { ok: true, code: row.access_code };
}

// ─── DELETE DELEGATE ────────────────────────────────────────────────
export async function deleteDelegate(id: string): Promise<ActionResult> {
  await requireDelegateChapterAdmin(id);
  const svc = await createServiceClient();
  // Guard: don't delete if on a team (FK has cascade but we'd rather ask the admin to remove first)
  const { count } = await svc
    .schema("future")
    .from("team_members")
    .select("delegate_id", { count: "exact", head: true })
    .eq("delegate_id", id);
  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error: "This delegate is on a team. Remove them from the team first.",
    };
  }
  const { error } = await svc
    .schema("future")
    .from("delegates")
    .delete()
    .eq("id", id);
  if (error) return { ok: false, error: safeError(error.message, "delegates.deleteDelegate") };
  revalidatePath("/yi-future/chapter/delegates");
  return { ok: true, message: "Delegate removed." };
}
