"use server";

// ═══════════════════════════════════════════════════════════════════════
// Yi-Future — a chapter admin moves ONE learner.
//
// Director's decision, 17 Dec 2026: teams stay locked for learners, but a
// chapter admin can
//   (1) move one learner from a (possibly locked) team to another team in the
//       same chapter and edition — moveLearnerToTeam;
//   (2) move one learner who picked the wrong chapter to the right chapter,
//       even when their team is locked — moveLearnerToChapter.
// Audit rows 45, 47, 56: until now only whole colleges or whole teams could be
// moved (#907, national admins only), never one learner.
//
// RULES
// • WHO. Team move: an admin of that chapter, or a national admin. Chapter
//   move: an admin of the learner's CURRENT chapter (they may send a learner
//   out of their own chapter, never pull one in from another), or a national
//   admin. Fails closed: a learner or team with no chapter is refused.
// • CAPTAIN. A captain is not moved while other members remain — the admin
//   presses "Make captain" on someone else first (that works on locked teams).
//   A captain who is the team's only member may be moved; the team is left
//   empty with no captain, and the message says so.
// • LEADER. If the learner was the team's designated leader, leadership goes
//   back to the captain (the same rule as a learner leaving on their own).
// • SIZE. The target team must have fewer than TEAM_SIZE_MAX members, counted
//   exactly. The target may be locked: the Director's point is that locks bind
//   learners, not the admin fixing a mistake.
// • RECORD FIRST. Team moves are written to future.team_placement_overrides
//   and chapter moves to future.chapter_transfer_log BEFORE anything changes.
//   If the record cannot be written, nothing moves.
// • Every refusal returns a sentence; nothing redirects.
//
// Every export is async — a "use server" file may export nothing else. The
// constants live in lib/yi-future/move-learner.ts.
// ═══════════════════════════════════════════════════════════════════════

import { revalidatePath } from "next/cache";
import {
  createClient,
  createServiceClient,
} from "@/lib/yi-future/supabase/server";
import {
  resolveFutureAccessOrNull,
  type FutureAccess,
} from "@/lib/yi-future/auth/require-access";
import { TEAM_SIZE_MAX } from "@/lib/yi-future/constants";
import { safeError } from "@/lib/yi-future/db-error";
import { isInviteExpired } from "@/lib/yi-future/invite-expiry";
import {
  CHAPTER_MOVE_LOG_UNAVAILABLE,
  MOVE_REASON_MAX,
} from "@/lib/yi-future/move-learner";

type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

// team_invitations, team_placement_overrides, chapter_transfer_log and
// yi_directory are not in the generated future types → loose client for those
// statements (the established pattern).
type AnyClient = any;

type TeamRow = {
  id: string;
  team_name: string;
  chapter_id: string | null;
  edition_id: string | null;
  captain_id: string | null;
  leader_delegate_id: string | null;
};

type LearnerRow = {
  id: string;
  full_name: string;
  chapter_id: string | null;
  edition_id: string | null;
  college_id: string | null;
  is_active: boolean | null;
};

// ─── (1) MOVE TO ANOTHER TEAM IN THE SAME CHAPTER ──────────────────────
export async function moveLearnerToTeam(input: {
  delegateId: string;
  fromTeamId: string;
  toTeamId: string;
  reason?: string;
}): Promise<ActionResult> {
  const access = await resolveFutureAccessOrNull();
  if (!access) {
    return { ok: false, error: "Nothing was moved. You are not signed in as a Yi Future admin." };
  }
  if (!input.delegateId || !input.fromTeamId || !input.toTeamId) {
    return { ok: false, error: "Nothing was moved. Pick the team to move this learner to." };
  }
  if (input.fromTeamId === input.toTeamId) {
    return { ok: false, error: "Nothing was moved. The learner is already on that team." };
  }
  const reason = (input.reason ?? "").trim();
  if (reason.length > MOVE_REASON_MAX) {
    return {
      ok: false,
      error: `Nothing was moved. The reason is ${reason.length} characters; keep it under ${MOVE_REASON_MAX}.`,
    };
  }

  const svc = await createServiceClient();
  const loose = svc as AnyClient;

  const from = await loadTeam(input.fromTeamId);
  if (!from || !from.chapter_id || !from.edition_id) {
    return { ok: false, error: "Nothing was moved. The learner's current team was not found — reload the page." };
  }
  if (!isAdminOf(access, from.chapter_id)) {
    return {
      ok: false,
      error: "Nothing was moved. Only an admin of this team's chapter (or a national admin) can move its learners.",
    };
  }

  const to = await loadTeam(input.toTeamId);
  if (!to || to.chapter_id !== from.chapter_id || to.edition_id !== from.edition_id) {
    return {
      ok: false,
      error: "Nothing was moved. The new team must be in the same chapter and the same edition — reload the page and pick again.",
    };
  }

  const learner = await loadLearner(input.delegateId);
  if (!learner || learner.chapter_id !== from.chapter_id || learner.is_active !== true) {
    return { ok: false, error: "Nothing was moved. That learner is not an active learner of this chapter — reload the page." };
  }

  const { data: memberRaw } = await svc
    .schema("future")
    .from("team_members")
    .select("team_id")
    .eq("delegate_id", learner.id)
    .maybeSingle();
  if ((memberRaw as { team_id: string } | null)?.team_id !== from.id) {
    return {
      ok: false,
      error: `Nothing was moved. ${learner.full_name} is no longer on ${from.team_name} — reload the page.`,
    };
  }

  const captainCheck = await checkCaptain(from, learner);
  if (!captainCheck.ok) return captainCheck;

  const { count: targetSize, error: countErr } = await svc
    .schema("future")
    .from("team_members")
    .select("delegate_id", { count: "exact", head: true })
    .eq("team_id", to.id);
  if (countErr) {
    return {
      ok: false,
      error: `Nothing was moved. The size of ${to.team_name} could not be read, and a move must never overfill a team. (${safeError(countErr.message, "move-learner.countTarget")})`,
    };
  }
  if ((targetSize ?? 0) >= TEAM_SIZE_MAX) {
    return {
      ok: false,
      error: `Nothing was moved. ${to.team_name} already has ${targetSize} members (the most a team can have is ${TEAM_SIZE_MAX}).`,
    };
  }

  const hadPendingInvite = await hasPendingInvite(learner.id);
  const actor = await describeActor(access.userId);

  // ── Record first. If this fails, nothing moves. ──
  const { data: recRaw, error: recErr } = await loose
    .schema("future")
    .from("team_placement_overrides")
    .insert({
      chapter_id: from.chapter_id,
      edition_id: from.edition_id,
      delegate_id: learner.id,
      delegate_name: learner.full_name,
      team_id: to.id,
      team_name: to.team_name,
      placed_by_user_id: access.userId,
      placed_by_name: actor.name,
      placed_by_email: actor.email,
      placed_by_scope: access.isNational ? "national" : "chapter",
      had_pending_invite: hadPendingInvite,
      reason: [`Moved by an admin from team "${from.team_name}".`, reason || null]
        .filter(Boolean)
        .join(" "),
      outcome: "pending",
    })
    .select("id")
    .maybeSingle();
  const recordId = (recRaw as { id: string } | null)?.id ?? null;
  if (recErr || !recordId) {
    return {
      ok: false,
      error: `Nothing was moved. The move could not be recorded, and a move that cannot be recorded must not happen.${
        recErr ? ` (${safeError(recErr.message, "move-learner.recordTeamMove")})` : ""
      }`,
    };
  }

  // ── The move: one UPDATE, so the learner is never left on no team. ──
  // Filtered on the source team so a stale page cannot move them twice. The
  // check_team_size trigger fires on INSERT only, so the exact count above is
  // the size guard here.
  const { data: movedRows, error: moveErr } = await svc
    .schema("future")
    .from("team_members")
    .update({ team_id: to.id, role_in_team: "member" })
    .eq("delegate_id", learner.id)
    .eq("team_id", from.id)
    .select("delegate_id");
  if (moveErr || !movedRows || movedRows.length === 0) {
    const detail = moveErr
      ? safeError(moveErr.message, "move-learner.moveMember")
      : "they were no longer on the old team";
    await loose
      .schema("future")
      .from("team_placement_overrides")
      .update({ outcome: "failed", error_detail: detail })
      .eq("id", recordId);
    return {
      ok: false,
      error: `${learner.full_name} was NOT moved: ${detail}. The attempt is recorded. Reload the page before trying again.`,
    };
  }

  const caveats: string[] = [];
  const { error: finErr } = await loose
    .schema("future")
    .from("team_placement_overrides")
    .update({ outcome: "applied", applied_at: new Date().toISOString() })
    .eq("id", recordId);
  if (finErr) {
    caveats.push("The record still reads “pending” because it could not be updated — the move itself went through.");
  }

  const pointerNote = await fixOldTeamPointers(from, learner);
  if (pointerNote) caveats.push(pointerNote);
  if (hadPendingInvite) {
    const inviteNote = await declinePendingInvites(learner);
    if (inviteNote) caveats.push(inviteNote);
  }

  revalidatePath("/yi-future/chapter/teams");
  revalidatePath(`/yi-future/chapter/teams/${from.id}`);
  revalidatePath(`/yi-future/chapter/teams/${to.id}`);
  revalidatePath("/yi-future/me/team");

  const emptied = captainCheck.soleMember
    ? ` ${from.team_name} is now empty and has no captain.`
    : "";
  return {
    ok: true,
    message: `${learner.full_name} moved from ${from.team_name} to ${to.team_name}.${emptied}${
      caveats.length ? ` ${caveats.join(" ")}` : ""
    }`,
  };
}

// ─── (2) MOVE TO ANOTHER CHAPTER ───────────────────────────────────────
export async function moveLearnerToChapter(input: {
  delegateId: string;
  toChapterId: string;
  reason?: string;
}): Promise<ActionResult> {
  const access = await resolveFutureAccessOrNull();
  if (!access) {
    return { ok: false, error: "Nothing was moved. You are not signed in as a Yi Future admin." };
  }
  if (!input.delegateId || !input.toChapterId) {
    return { ok: false, error: "Nothing was moved. Pick the chapter to move this learner to." };
  }
  const reason = (input.reason ?? "").trim();
  if (reason.length > MOVE_REASON_MAX) {
    return {
      ok: false,
      error: `Nothing was moved. The reason is ${reason.length} characters; keep it under ${MOVE_REASON_MAX}.`,
    };
  }

  const svc = await createServiceClient();
  const loose = svc as AnyClient;

  const learner = await loadLearner(input.delegateId);
  if (!learner || !learner.chapter_id) {
    return { ok: false, error: "Nothing was moved. That learner was not found — reload the page." };
  }
  const fromChapterId = learner.chapter_id;
  // An admin may send a learner OUT of their own chapter, never pull one in.
  if (!isAdminOf(access, fromChapterId)) {
    return {
      ok: false,
      error: "Nothing was moved. Only an admin of the learner's current chapter (or a national admin) can move them to another chapter.",
    };
  }
  if (input.toChapterId === fromChapterId) {
    return { ok: false, error: "Nothing was moved. The learner is already in that chapter." };
  }

  const { data: chapterRows } = await svc
    .schema("yi")
    .from("chapters")
    .select("id, name, is_active")
    .in("id", [fromChapterId, input.toChapterId]);
  const chapters =
    (chapterRows as { id: string; name: string; is_active: boolean | null }[] | null) ?? [];
  const fromChapter = chapters.find((c) => c.id === fromChapterId);
  const toChapter = chapters.find((c) => c.id === input.toChapterId);
  if (!fromChapter || !toChapter || toChapter.is_active !== true) {
    return { ok: false, error: "Nothing was moved. That chapter is not an active chapter — reload the page." };
  }

  // Off their team first: a team belongs to one chapter.
  const { data: memberRaw } = await svc
    .schema("future")
    .from("team_members")
    .select("team_id")
    .eq("delegate_id", learner.id)
    .maybeSingle();
  const currentTeamId = (memberRaw as { team_id: string } | null)?.team_id ?? null;
  const team = currentTeamId ? await loadTeam(currentTeamId) : null;
  if (currentTeamId && !team) {
    return { ok: false, error: "Nothing was moved. The learner's team could not be read — reload the page." };
  }
  let soleMember = false;
  if (team) {
    const captainCheck = await checkCaptain(team, learner);
    if (!captainCheck.ok) return captainCheck;
    soleMember = captainCheck.soleMember;
  }

  // Their college is filed under the old chapter. If the new chapter has the
  // same college (same name and city), point them at it; otherwise leave it
  // and tell the admin.
  const college = await matchCollegeInChapter(learner.college_id, input.toChapterId);

  const actor = await describeActor(access.userId);
  const hadPendingInvite = await hasPendingInvite(learner.id);

  // ── Record first. If this fails, nothing moves. ──
  const { error: logErr } = await loose
    .schema("future")
    .from("chapter_transfer_log")
    .insert({
      transferred_by: actor.name ?? actor.email ?? access.userId,
      entity_type: "delegate",
      entity_id: learner.id,
      entity_name: learner.full_name,
      from_chapter_id: fromChapterId,
      to_chapter_id: input.toChapterId,
      from_chapter_name: fromChapter.name,
      to_chapter_name: toChapter.name,
      delegates_moved: 1,
      reason:
        [
          team ? `Taken off team "${team.team_name}".` : null,
          reason || null,
        ]
          .filter(Boolean)
          .join(" ") || null,
      batch_id: crypto.randomUUID(),
    });
  if (logErr) {
    // 23514 = CHECK violation: the live log does not yet accept 'delegate'.
    if ((logErr as { code?: string }).code === "23514") {
      return { ok: false, error: CHAPTER_MOVE_LOG_UNAVAILABLE };
    }
    return {
      ok: false,
      error: `Nothing was moved. The move could not be recorded, and a move that cannot be recorded must not happen. (${safeError(
        logErr.message,
        "move-learner.recordChapterMove"
      )})`,
    };
  }

  if (team) {
    const { error: leaveErr } = await svc
      .schema("future")
      .from("team_members")
      .delete()
      .eq("delegate_id", learner.id)
      .eq("team_id", team.id);
    if (leaveErr) {
      return {
        ok: false,
        error: `Nothing was moved — ${learner.full_name} could not be taken off ${team.team_name} (${safeError(
          leaveErr.message,
          "move-learner.leaveTeam"
        )}). A record of the attempt was written.`,
      };
    }
  }

  const patch: { chapter_id: string; college_id?: string } = {
    chapter_id: input.toChapterId,
  };
  if (college.matchId) patch.college_id = college.matchId;
  const { data: movedRows, error: moveErr } = await svc
    .schema("future")
    .from("delegates")
    .update(patch)
    .eq("id", learner.id)
    .eq("chapter_id", fromChapterId)
    .select("id");
  if (moveErr || !movedRows || movedRows.length === 0) {
    const detail = moveErr
      ? safeError(moveErr.message, "move-learner.moveChapter")
      : "their chapter changed while this page was open";
    return {
      ok: false,
      error: team
        ? `Partly done: ${learner.full_name} was taken off ${team.team_name} but is still in ${fromChapter.name} (${detail}). Reload and try the chapter move again.`
        : `${learner.full_name} was NOT moved: ${detail}. Reload and try again.`,
    };
  }

  const notes: string[] = [];
  if (team) {
    const pointerNote = await fixOldTeamPointers(team, learner);
    if (pointerNote) notes.push(pointerNote);
    notes.push(
      soleMember
        ? `They were taken off ${team.team_name}, which is now empty and has no captain.`
        : `They were taken off ${team.team_name}.`
    );
  }
  if (college.note) notes.push(college.note);
  if (hadPendingInvite) {
    const inviteNote = await declinePendingInvites(learner);
    if (inviteNote) notes.push(inviteNote);
  }

  revalidatePath("/yi-future/chapter/delegates");
  revalidatePath(`/yi-future/chapter/delegates/${learner.id}/edit`);
  revalidatePath("/yi-future/chapter/teams");
  if (team) revalidatePath(`/yi-future/chapter/teams/${team.id}`);
  revalidatePath("/yi-future/me/team");
  revalidatePath("/yi-future/national/admin/chapter-transfer");

  return {
    ok: true,
    message: `${learner.full_name} moved from ${fromChapter.name} to ${toChapter.name}. ${notes.join(" ")}`.trim(),
  };
}

// ─── helpers (not exported — a "use server" file exports only actions) ──

function isAdminOf(access: FutureAccess, chapterId: string | null): boolean {
  if (!chapterId) return false; // fail closed
  return access.isNational || access.chapterIds.includes(chapterId);
}

async function loadTeam(teamId: string): Promise<TeamRow | null> {
  const svc = await createServiceClient();
  const { data } = await svc
    .schema("future")
    .from("teams")
    .select("id, team_name, chapter_id, edition_id, captain_id, leader_delegate_id")
    .eq("id", teamId)
    .maybeSingle();
  return (data as TeamRow | null) ?? null;
}

async function loadLearner(delegateId: string): Promise<LearnerRow | null> {
  const svc = await createServiceClient();
  const { data } = await svc
    .schema("future")
    .from("delegates")
    .select("id, full_name, chapter_id, edition_id, college_id, is_active")
    .eq("id", delegateId)
    .maybeSingle();
  return (data as LearnerRow | null) ?? null;
}

/**
 * A captain is not moved while others remain on the team: the team would be
 * left without a captain and nobody told. A captain who is the only member may
 * be moved (soleMember = true) and the empty team loses its captain.
 */
async function checkCaptain(
  team: TeamRow,
  learner: LearnerRow
): Promise<{ ok: true; soleMember: boolean } | { ok: false; error: string }> {
  if (team.captain_id !== learner.id) return { ok: true, soleMember: false };
  const svc = await createServiceClient();
  const { count, error } = await svc
    .schema("future")
    .from("team_members")
    .select("delegate_id", { count: "exact", head: true })
    .eq("team_id", team.id);
  if (error) {
    return {
      ok: false,
      error: `Nothing was moved. ${team.team_name}'s members could not be counted (${safeError(error.message, "move-learner.countSource")}).`,
    };
  }
  if ((count ?? 0) > 1) {
    return {
      ok: false,
      error: `Nothing was moved. ${learner.full_name} is the captain of ${team.team_name}. Press "Make captain" on another member of ${team.team_name} first, then move ${learner.full_name}.`,
    };
  }
  return { ok: true, soleMember: true };
}

/**
 * After the learner leaves: clear captain_id if it was them (only possible when
 * they were the sole member), and hand leadership back to the captain if they
 * were the designated leader. Returns a caveat if the write failed.
 */
async function fixOldTeamPointers(
  team: TeamRow,
  learner: LearnerRow
): Promise<string | null> {
  const wasCaptain = team.captain_id === learner.id;
  const wasLeader = team.leader_delegate_id === learner.id;
  if (!wasCaptain && !wasLeader) return null;

  const patch: { captain_id?: null; leader_delegate_id?: string | null; updated_at: string } = {
    updated_at: new Date().toISOString(),
  };
  if (wasCaptain) patch.captain_id = null;
  if (wasLeader) patch.leader_delegate_id = wasCaptain ? null : team.captain_id;

  const svc = await createServiceClient();
  const { error } = await svc
    .schema("future")
    .from("teams")
    .update(patch as never)
    .eq("id", team.id);
  if (error) {
    return `${team.team_name} still lists ${learner.full_name} as its ${
      wasCaptain ? "captain" : "leader"
    } because that could not be updated — set a new ${wasCaptain ? "captain" : "leader"} on ${team.team_name}'s page.`;
  }
  return null;
}

async function hasPendingInvite(delegateId: string): Promise<boolean> {
  const svc = await createServiceClient();
  const { data } = await (svc as AnyClient)
    .schema("future")
    .from("team_invitations")
    .select("id, created_at")
    .eq("invited_delegate_id", delegateId)
    .eq("status", "pending");
  return ((data as { id: string; created_at: string }[] | null) ?? []).some(
    (i) => !isInviteExpired(i.created_at)
  );
}

/**
 * Pending invitations can no longer be accepted (the learner is now on a team,
 * or in another chapter). "declined", never "accepted" — the learner did not
 * answer them. Same as the placement override.
 */
async function declinePendingInvites(learner: LearnerRow): Promise<string | null> {
  const svc = await createServiceClient();
  const { error } = await (svc as AnyClient)
    .schema("future")
    .from("team_invitations")
    .update({ status: "declined", responded_at: new Date().toISOString() })
    .eq("invited_delegate_id", learner.id)
    .eq("status", "pending");
  return error
    ? `${learner.full_name} still has an unanswered team invitation on file; it will fail if they press Accept.`
    : null;
}

/**
 * The same college (same name and city) in the target chapter, following
 * merged_into to the surviving record — the rule transferToChapter uses.
 */
async function matchCollegeInChapter(
  collegeId: string | null,
  chapterId: string
): Promise<{ matchId: string | null; note: string | null }> {
  if (!collegeId) return { matchId: null, note: null };
  const svc = await createServiceClient();
  const { data: colRaw } = await svc
    .schema("future")
    .from("colleges")
    .select("id, name, city")
    .eq("id", collegeId)
    .maybeSingle();
  const col = colRaw as { id: string; name: string; city: string | null } | null;
  if (!col) return { matchId: null, note: null };

  const { data } = await svc
    .schema("future")
    .from("colleges")
    .select("id, name, city, merged_into")
    .eq("chapter_id", chapterId);
  const rows =
    (data as { id: string; name: string; city: string | null; merged_into: string | null }[] | null) ?? [];
  const key = (n: string, c: string | null) =>
    `${n.trim().toLowerCase()}|${(c ?? "").trim().toLowerCase()}`;
  const byId = new Map(rows.map((r) => [r.id, r]));
  let cur = rows.find((r) => key(r.name, r.city) === key(col.name, col.city)) ?? null;
  for (let hop = 0; cur && hop < 5 && cur.merged_into; hop++) {
    const next = byId.get(cur.merged_into);
    if (!next) break;
    cur = next;
  }
  if (cur) {
    return { matchId: cur.id, note: `Their college is now ${cur.name} in the new chapter.` };
  }
  return {
    matchId: null,
    note: `Their college (${col.name}) is still filed under the old chapter — the new chapter's admin can pick the right college on the learner's edit page.`,
  };
}

/** Name and email of the acting admin, for the record. Never throws. */
async function describeActor(
  userId: string
): Promise<{ name: string | null; email: string | null }> {
  let email: string | null = null;
  let name: string | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    email = user?.email ?? null;
  } catch {
    // The gate already passed; carry on unnamed.
  }
  try {
    const svc = await createServiceClient();
    const { data } = await (svc as AnyClient)
      .schema("yi_directory")
      .from("people")
      .select("full_name, email")
      .eq("user_id", userId)
      .maybeSingle();
    const p = data as { full_name: string | null; email: string | null } | null;
    if (p) {
      name = p.full_name ?? null;
      email = email ?? p.email ?? null;
    }
  } catch {
    // Same reasoning.
  }
  return { name, email };
}
