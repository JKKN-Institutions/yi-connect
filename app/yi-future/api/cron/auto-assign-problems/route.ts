/**
 * GET /api/cron/auto-assign-problems
 *
 * Vercel Cron endpoint (hourly). For every active edition whose
 * `team_picks_deadline` has passed, finds teams in that edition with
 * `problem_statement_id IS NULL` and auto-assigns each one a problem
 * statement.
 *
 * Algorithm per team (desk call 17 Dec, Director can change it):
 *   0. If the team ranked problems (future.problem_preferences), take its
 *      highest-ranked choice that is still an active problem of this
 *      edition. Otherwise:
 *   1. Resolve captain's `preferred_track_slug` (if any).
 *   2. Pool active problem statements:
 *        - If captain has a preferred track → problems in that track.
 *        - Fallback → any active problem.
 *   3. Among the pool, prefer the problem with the FEWEST other teams in
 *      the same chapter (soft load-balance).
 *   4. Update team: set problem_statement_id, status='problem_selected',
 *      updated_at=now().
 *   5. No notice is logged: the old row had a blank recipient and status
 *      'pending', so the 5-minute email sender would have tried (and
 *      failed) to mail it, once per team. The JSON result lists counts.
 *
 * Idempotent: a team already assigned a problem is skipped.
 *
 * Guards (Future 6.0 bug audit, row 35, when this was first scheduled):
 *   - Does nothing unless a national admin has set the edition's
 *     `team_picks_deadline` and it has passed. No edition has one set.
 *   - Only problems of THIS edition (via tracks.edition_id): two editions
 *     have active problems at the same time.
 *   - Locked (is_frozen) teams are never changed.
 *   - An edition whose current_stage is 'completed' is never touched.
 *
 * Auth: Vercel Cron's `Authorization: Bearer <CRON_SECRET>`, or header
 * X-Cron-Secret, same as lock-teams.
 *
 * Returns JSON:
 *   { editions_processed, teams_auto_assigned, teams_skipped, errors }
 */

import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/yi-future/supabase/server";
import { fetchAllRows } from "@/lib/pagination";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// ~800 teams means ~800 one-by-one writes; a run cut short is safe, because
// the next hourly run picks up the teams still without a problem.
export const maxDuration = 300;

// ─── Types ──────────────────────────────────────────────────────────────────

type Edition = {
  id: string;
  slug: string;
  name: string;
  team_picks_deadline: string | null;
  current_stage: string | null;
};

type UnassignedTeam = {
  id: string;
  team_name: string;
  chapter_id: string;
  edition_id: string;
  captain_id: string | null;
};

type DelegateLite = {
  id: string;
  preferred_track_slug: string | null;
};

type ProblemRow = {
  id: string;
  title: string;
  track_id: string;
  tracks: { slug: string } | null;
};

type PreferenceRow = {
  team_id: string;
  problem_statement_id: string;
  rank: number;
};

type TeamCountRow = {
  problem_statement_id: string;
  chapter_id: string;
};

// ─── Helpers ────────────────────────────────────────────────────────────────

function isAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;
  return (
    request.headers.get("x-cron-secret") === cronSecret ||
    request.headers.get("authorization") === `Bearer ${cronSecret}`
  );
}

function pickProblemForTeam(
  pool: ProblemRow[],
  countsForChapter: Map<string, number>
): ProblemRow | null {
  if (pool.length === 0) return null;
  // Sort by current usage in this chapter (ascending) — tie-break by display order via problem.id
  return [...pool].sort((a, b) => {
    const ca = countsForChapter.get(a.id) ?? 0;
    const cb = countsForChapter.get(b.id) ?? 0;
    if (ca !== cb) return ca - cb;
    return a.id.localeCompare(b.id);
  })[0] ?? null;
}

// ─── Main ───────────────────────────────────────────────────────────────────

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const svc = await createServiceClient();
  const nowIso = new Date().toISOString();

  // 1. Editions past their deadline.
  const { data: editions, error: edErr } = await svc
    .schema("future")
    .from("editions")
    .select("id, slug, name, team_picks_deadline, current_stage" as never)
    .eq("is_active", true);

  if (edErr) {
    console.error("[auto-assign-problems] editions query failed:", edErr.message);
    return NextResponse.json({ error: edErr.message }, { status: 500 });
  }

  const dueEditions = ((editions as unknown as Edition[]) ?? []).filter(
    (e) =>
      e.team_picks_deadline &&
      e.team_picks_deadline < nowIso &&
      // A finished edition is never touched, even if still marked active.
      e.current_stage !== "completed"
  );

  if (dueEditions.length === 0) {
    return NextResponse.json({
      editions_processed: 0,
      teams_auto_assigned: 0,
      teams_skipped: 0,
      errors: [],
      message: "No editions past deadline.",
    });
  }

  let totalAssigned = 0;
  let totalSkipped = 0;
  const errors: { team_id: string; error: string }[] = [];

  for (const edition of dueEditions) {
    // 2. Unassigned, unlocked teams in this edition (paged past the
    //    1,000-row cap: Future 6.0 has 2,900+ teams).
    const unassigned = await fetchAllRows<UnassignedTeam>((from, to) =>
      svc
        .schema("future")
        .from("teams")
        .select("id, team_name, chapter_id, edition_id, captain_id")
        .eq("edition_id", edition.id)
        .is("problem_statement_id", null)
        .eq("is_frozen", false)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: UnassignedTeam[] | null;
        error: unknown;
      }>
    );
    if (unassigned.length === 0) continue;

    // 3. Active problems of THIS edition, with track slugs.
    const { data: problems } = await svc
      .schema("future")
      .from("problem_statements")
      .select("id, title, track_id, tracks!inner(slug, edition_id)")
      .eq("is_active", true)
      .eq("tracks.edition_id", edition.id);

    const allProblems = (problems as unknown as ProblemRow[]) ?? [];
    if (allProblems.length === 0) continue;

    // 4. Current per-chapter counts (for load-balancing), paged.
    const existing = await fetchAllRows<TeamCountRow>((from, to) =>
      svc
        .schema("future")
        .from("teams")
        .select("problem_statement_id, chapter_id")
        .eq("edition_id", edition.id)
        .not("problem_statement_id", "is", null)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: TeamCountRow[] | null;
        error: unknown;
      }>
    );

    const countsByChapter = new Map<string, Map<string, number>>();
    for (const t of existing) {
      let m = countsByChapter.get(t.chapter_id);
      if (!m) {
        m = new Map();
        countsByChapter.set(t.chapter_id, m);
      }
      m.set(t.problem_statement_id, (m.get(t.problem_statement_id) ?? 0) + 1);
    }

    // 5. Captain preferred-track lookup.
    //    In chunks: hundreds of ids in one .in() list overflow the request URL.
    const captainIds = unassigned.map((t) => t.captain_id).filter(Boolean) as string[];
    // 5b. Ranked choices, best first, per team (chunked like captains).
    const teamIds = unassigned.map((t) => t.id);
    const rankedByTeam = new Map<string, string[]>();
    for (let i = 0; i < teamIds.length; i += 150) {
      const { data: prefs } = await svc
        .schema("future")
        .from("problem_preferences" as never)
        .select("team_id, problem_statement_id, rank")
        .in("team_id", teamIds.slice(i, i + 150))
        .order("rank", { ascending: true });
      for (const r of (prefs as unknown as PreferenceRow[] | null) ?? []) {
        const list = rankedByTeam.get(r.team_id) ?? [];
        list.push(r.problem_statement_id);
        rankedByTeam.set(r.team_id, list);
      }
    }
    const problemById = new Map(allProblems.map((p) => [p.id, p]));

    const captainById = new Map<string, DelegateLite>();
    for (let i = 0; i < captainIds.length; i += 150) {
      const { data: captains } = await svc
        .schema("future")
        .from("delegates")
        .select("id, preferred_track_slug")
        .in("id", captainIds.slice(i, i + 150));
      for (const c of (captains as DelegateLite[] | null) ?? []) {
        captainById.set(c.id, c);
      }
    }

    // 6. Assign one by one.
    for (const team of unassigned) {
      try {
        const captain = team.captain_id ? captainById.get(team.captain_id) : null;
        const preferredSlug = captain?.preferred_track_slug ?? null;

        const rankedChoice =
          (rankedByTeam.get(team.id) ?? [])
            .map((id) => problemById.get(id))
            .find((p): p is ProblemRow => Boolean(p)) ?? null;

        let pool: ProblemRow[];
        if (rankedChoice) {
          pool = [rankedChoice];
        } else if (preferredSlug) {
          pool = allProblems.filter((p) => p.tracks?.slug === preferredSlug);
          if (pool.length === 0) pool = allProblems; // fallback
        } else {
          pool = allProblems;
        }

        const counts = countsByChapter.get(team.chapter_id) ?? new Map<string, number>();
        const chosen = pickProblemForTeam(pool, counts);
        if (!chosen) {
          totalSkipped++;
          continue;
        }

        const { data: updated, error: updErr } = await svc
          .schema("future")
          .from("teams")
          .update({
            problem_statement_id: chosen.id,
            status: "problem_selected",
            updated_at: nowIso,
          })
          .eq("id", team.id)
          // Re-check at write time: a team that picked or locked since the
          // read above is left alone.
          .is("problem_statement_id", null)
          .eq("is_frozen", false)
          .select("id");

        if (updErr) {
          errors.push({ team_id: team.id, error: updErr.message });
          continue;
        }
        if (!updated || (updated as unknown[]).length === 0) {
          // Picked or locked since the read: left alone.
          totalSkipped++;
          continue;
        }

        // Update local count so the next pick in the same loop knows.
        counts.set(chosen.id, (counts.get(chosen.id) ?? 0) + 1);
        countsByChapter.set(team.chapter_id, counts);

        totalAssigned++;
      } catch (e) {
        errors.push({
          team_id: team.id,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
  }

  return NextResponse.json({
    editions_processed: dueEditions.length,
    teams_auto_assigned: totalAssigned,
    teams_skipped: totalSkipped,
    errors,
  });
}
