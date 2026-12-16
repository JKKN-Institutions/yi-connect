import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createServiceClient } from "@/lib/yi-future/supabase/server";
import { fetchAllRows } from "@/lib/pagination";
import { getChapterContext } from "@/lib/yi-future/chapter-context";
import {
  updateTeamName,
  setTeamCaptain,
  pickProblemStatement,
  clearProblem,
  deleteTeam,
} from "@/app/yi-future/actions/teams";
import { validateTeamForSubmission } from "@/lib/yi-future/team-validation";
import { inviteMember, removeMember } from "@/app/yi-future/actions/members";
import { TEAM_SIZE_MAX } from "@/lib/yi-future/constants";
import { TrackIcon, trackIconText } from "@/components/yi-future/TrackIcon";
import { unfreezeTeam } from "@/app/yi-future/actions/team-invites";
import { placeDelegateDirectly } from "@/app/yi-future/actions/placement-override";
import { ActionResultForm } from "@/components/yi-future/admin/ActionResultForm";
import { moveLearnerToTeam } from "@/app/yi-future/actions/move-learner";

type TeamDetail = {
  id: string;
  chapter_id: string;
  edition_id: string;
  team_name: string;
  status: string | null;
  captain_id: string | null;
  problem_statement_id: string | null;
  is_frozen: boolean | null;
  team_members: {
    delegate_id: string;
    role_in_team: string | null;
    delegates: { full_name: string; email: string | null };
  }[];
  problem_statements: { title: string; short_description: string } | null;
};

type Delegate = {
  id: string;
  full_name: string;
  email: string | null;
  team_members: { team_id: string }[];
};

type Problem = {
  id: string;
  title: string;
  short_description: string;
  is_active: boolean | null;
  tracks: { id: string; name: string; icon: string | null } | null;
};

async function getTeam(id: string): Promise<TeamDetail | null> {
  const svc = await createServiceClient();
  const { data } = await svc
    .schema("future")
    .from("teams")
    .select(
      "id, chapter_id, edition_id, team_name, status, captain_id, problem_statement_id, is_frozen, team_members(delegate_id, role_in_team, delegates(full_name, email)), problem_statements(title, short_description)"
    )
    .eq("id", id)
    .maybeSingle();
  return (data as unknown as TeamDetail) ?? null;
}

async function getAvailableDelegates(
  chapterId: string,
  editionId: string
): Promise<Delegate[]> {
  const svc = await createServiceClient();
  // Was losing every delegate past PostgREST's ~1000-row cap, so unteamed
  // delegates in a large chapter never showed up in the "pick a delegate"
  // dropdown and could not be added to a team from here.
  return await fetchAllRows<Delegate>((from, to) =>
    svc
      .schema("future")
      .from("delegates")
      .select("id, full_name, email, team_members(team_id)")
      .eq("chapter_id", chapterId)
      .eq("edition_id", editionId)
      .eq("is_active", true)
      .order("full_name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to) as unknown as PromiseLike<{
      data: Delegate[] | null;
      error: unknown;
    }>
  );
}

/** Other teams in this chapter + edition, as targets for moving one learner. */
async function getOtherTeams(
  chapterId: string,
  editionId: string,
  excludeTeamId: string
): Promise<{ id: string; team_name: string; members: number; is_frozen: boolean }[]> {
  const svc = await createServiceClient();
  const rows = await fetchAllRows<{
    id: string;
    team_name: string;
    is_frozen: boolean | null;
    team_members: { count: number }[];
  }>((from, to) =>
    svc
      .schema("future")
      .from("teams")
      .select("id, team_name, is_frozen, team_members(count)")
      .eq("chapter_id", chapterId)
      .eq("edition_id", editionId)
      .neq("id", excludeTeamId)
      .order("team_name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to) as unknown as PromiseLike<{
      data: {
        id: string;
        team_name: string;
        is_frozen: boolean | null;
        team_members: { count: number }[];
      }[] | null;
      error: unknown;
    }>
  );
  return rows.map((t) => ({
    id: t.id,
    team_name: t.team_name,
    members: t.team_members?.[0]?.count ?? 0,
    is_frozen: t.is_frozen === true,
  }));
}

async function getChapterProblems(editionId: string): Promise<Problem[]> {
  const svc = await createServiceClient();

  // Future 6.0: every chapter runs all 4 tracks, so the admin can allocate
  // ANY of the 12 problem statements (4 tracks × 3 each) for the active
  // edition — do NOT filter by the chapter's primary track assignment.
  const { data } = await svc
    .schema("future")
    .from("problem_statements")
    .select(
      "id, title, short_description, is_active, tracks!inner(id, edition_id, name, icon)"
    )
    .eq("is_active", true)
    .eq("tracks.edition_id", editionId)
    .order("display_order", { ascending: true });
  return (data as unknown as Problem[]) ?? [];
}

export default async function TeamDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await getChapterContext();
  if (!ctx) redirect("/yi-future/chapter");

  const { id } = await params;
  const team = await getTeam(id);
  if (!team) notFound();
  if (team.chapter_id !== ctx.chapterId) redirect("/yi-future/chapter/teams");

  const [delegates, problems, otherTeams] = await Promise.all([
    getAvailableDelegates(team.chapter_id, team.edition_id),
    getChapterProblems(team.edition_id),
    getOtherTeams(team.chapter_id, team.edition_id, team.id),
  ]);

  // Open unlock request from the captain (BUG-494) — shown inside the
  // frozen banner; unfreezing auto-resolves it.
  let unlockRequest: { reason: string; created_at: string } | null = null;
  if (team.is_frozen) {
    const svc = await createServiceClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: req } = await (svc as any)
      .schema("future")
      .from("team_unlock_requests")
      .select("reason, created_at")
      .eq("team_id", team.id)
      .eq("status", "open")
      .maybeSingle();
    unlockRequest = (req as { reason: string; created_at: string } | null) ?? null;
  }

  // Group the 12 problems by track so the picker reads track-by-track.
  const problemsByTrack = problems.reduce<
    { trackId: string; trackName: string; trackIcon: string | null; items: Problem[] }[]
  >((acc, p) => {
    const tId = p.tracks?.id ?? "untracked";
    const tName = p.tracks?.name ?? "Other";
    let group = acc.find((g) => g.trackId === tId);
    if (!group) {
      group = {
        trackId: tId,
        trackName: tName,
        trackIcon: p.tracks?.icon ?? null,
        items: [],
      };
      acc.push(group);
    }
    group.items.push(p);
    return acc;
  }, []);

  const memberIds = new Set(team.team_members.map((m) => m.delegate_id));
  const validation = validateTeamForSubmission({
    members_count: team.team_members.length,
    captain_id: team.captain_id,
    problem_statement_id: team.problem_statement_id,
  });

  async function renameAction(formData: FormData) {
    "use server";
    return await updateTeamName(team!.id, team!.edition_id, formData);
  }

  async function inviteMemberAction(formData: FormData) {
    "use server";
    const did = String(formData.get("delegate_id") ?? "");
    // BUG-466: the result was discarded, so "team is locked" (and every other
    // refusal) looked like a silent page refresh. Return it for display.
    return await inviteMember(team!.id, did);
  }

  async function removeMemberAction(formData: FormData) {
    "use server";
    const did = String(formData.get("delegate_id") ?? "");
    return await removeMember(team!.id, did);
  }

  /**
   * Admin moves ONE learner from this team to another team in the chapter —
   * works even when this team is locked (Director, 17 Dec 2026). Rules and the
   * record live in moveLearnerToTeam.
   */
  async function moveMemberAction(formData: FormData) {
    "use server";
    return await moveLearnerToTeam({
      delegateId: String(formData.get("delegate_id") ?? ""),
      fromTeamId: team!.id,
      toTeamId: String(formData.get("to_team_id") ?? ""),
      reason: String(formData.get("reason") ?? "").trim() || undefined,
    });
  }

  async function setCaptainAction(formData: FormData) {
    "use server";
    const did = String(formData.get("delegate_id") ?? "");
    return await setTeamCaptain(team!.id, did);
  }

  async function pickProblemAction(formData: FormData) {
    "use server";
    const pid = String(formData.get("problem_id") ?? "");
    return await pickProblemStatement(team!.id, pid);
  }

  async function clearProblemAction() {
    "use server";
    return await clearProblem(team!.id);
  }

  /**
   * Add a delegate to this team WITHOUT waiting for them to accept.
   *
   * The Invite control above is consent-based: it creates a pending invitation
   * and the student joins only when they accept. That is right for normal
   * onboarding and wrong on event day, when the student is standing in the room
   * and an organiser needs them scoreable now. It also deadlocks an empty team:
   * inviting needs a captain, and a captain must already be a member, so a team
   * created with nobody on it can never be filled from this page.
   *
   * Reuses placeDelegateDirectly rather than inserting team_members here, so
   * every direct add lands in future.team_placement_overrides with who did it
   * and why. The audit is the reason this power is allowed to exist.
   */
  async function directAddAction(formData: FormData) {
    "use server";
    const did = String(formData.get("delegate_id") ?? "");
    if (!did) return { ok: false as const, error: "Pick a delegate first." };
    const res = await placeDelegateDirectly({
      chapterId: team!.chapter_id,
      delegateId: did,
      teamId: team!.id,
      reason: String(formData.get("reason") ?? "").trim() || undefined,
      acknowledged: true,
    });
    if (!res.ok) return { ok: false as const, error: res.error };
    // caveat = placed, but a follow-up write (e.g. the audit row) did not land.
    // Surface it rather than reporting a clean success.
    return {
      ok: true as const,
      message: `${res.delegateName} added to ${res.teamName}.${
        res.caveat ? ` ${res.caveat}` : ""
      }`,
    };
  }

  async function deleteTeamAction() {
    "use server";
    // Only leave the page once the delete actually succeeded. Redirecting
    // unconditionally sent the admin back to the team list on failure, so a
    // refused delete was indistinguishable from a successful one.
    const res = await deleteTeam(team!.id);
    if (!res.ok) return res;
    redirect("/yi-future/chapter/teams");
  }

  async function unfreezeTeamAction() {
    "use server";
    return await unfreezeTeam(team!.id);
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/yi-future/chapter/teams"
          className="text-xs font-semibold tracking-widest text-navy/50 hover:text-navy uppercase"
        >
          ← All teams
        </Link>
        <h2 className="mt-2 text-2xl font-bold text-navy">
          {team.team_name}
        </h2>
        <p className="mt-1 text-sm text-navy/60">
          {team.team_members.length} member(s) · status:{" "}
          <code className="px-1.5 py-0.5 bg-navy/5 rounded text-xs font-mono">
            {team.status ?? "registered"}
          </code>
        </p>
      </div>

      {/* Submission readiness */}
      {validation.ok ? (
        <div className="bg-yi-green/10 border border-yi-green/30 text-yi-green rounded-md p-3 text-sm font-semibold">
          ✓ Ready for submissions. Captain set, problem picked, team has at
          least 3 members.
        </div>
      ) : (
        <div className="bg-yi-saffron/10 border border-yi-saffron/30 rounded-md p-3 text-sm">
          <div className="font-semibold text-yi-saffron">
            Not ready yet:
          </div>
          <ul className="mt-1 ml-4 list-disc text-navy/80">
            {validation.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Frozen banner + unfreeze (chapter-admin) */}
      {team.is_frozen && (
        <div className="bg-navy/5 border border-navy/20 rounded-md p-3 flex items-center justify-between gap-4">
          <div className="text-sm text-navy/80">
            <span className="font-semibold text-navy">Team is frozen.</span>{" "}
            Members cannot change their roster or problem statement until you
            unfreeze it.
            {unlockRequest && (
              <div className="mt-1.5 p-2 rounded bg-[#F5A623]/15 border border-[#F5A623]/40 text-navy">
                🔓 <span className="font-semibold">Captain requested an unlock</span>{" "}
                <span className="text-xs text-navy/50">
                  (
                  {new Date(unlockRequest.created_at).toLocaleDateString(
                    undefined,
                    { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }
                  )}
                  )
                </span>
                : “{unlockRequest.reason}” — unfreezing clears the request.
              </div>
            )}
          </div>
          <ActionResultForm action={unfreezeTeamAction}>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-navy text-ivory text-sm font-semibold hover:bg-navy-dark whitespace-nowrap"
            >
              Unfreeze team
            </button>
          </ActionResultForm>
        </div>
      )}

      {/* Name edit */}
      <section className="bg-white border border-navy/10 rounded-lg p-5">
        <h3 className="text-sm font-bold text-navy mb-3">Team name</h3>
        <ActionResultForm action={renameAction} className="flex flex-wrap gap-2">
          <input
            name="team_name"
            required
            defaultValue={team.team_name}
            className="flex-1 px-3 py-2 border border-navy/20 rounded-md text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-md bg-navy text-ivory text-sm font-semibold hover:bg-navy-dark"
          >
            Save
          </button>
        </ActionResultForm>
      </section>

      {/* Members */}
      <section className="bg-white border border-navy/10 rounded-lg p-5">
        <h3 className="text-sm font-bold text-navy mb-3">
          Members ({team.team_members.length}/{TEAM_SIZE_MAX})
        </h3>
        {team.team_members.length === 0 ? (
          <p className="text-sm text-navy/50 italic mb-4">
            No members yet. Add delegates from the dropdown below.
          </p>
        ) : (
          <ul className="space-y-1.5 mb-4">
            {team.team_members.map((m) => (
              <li
                key={m.delegate_id}
                className="p-2 rounded border border-navy/10"
              >
                <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-navy">
                    {m.delegates.full_name}
                    {team.captain_id === m.delegate_id && (
                      <span className="ml-2 text-[10px] font-semibold text-yi-gold bg-yi-gold/10 px-1.5 py-0.5 rounded">
                        CAPTAIN
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-navy/50">
                    {m.delegates.email ?? "—"} · role: {m.role_in_team ?? "member"}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {team.captain_id !== m.delegate_id && (
                    <ActionResultForm action={setCaptainAction}>
                      <input
                        type="hidden"
                        name="delegate_id"
                        value={m.delegate_id}
                      />
                      <button
                        type="submit"
                        className="text-xs text-navy/60 hover:text-yi-gold"
                      >
                        Make captain
                      </button>
                    </ActionResultForm>
                  )}
                  <ActionResultForm action={removeMemberAction}>
                    <input
                      type="hidden"
                      name="delegate_id"
                      value={m.delegate_id}
                    />
                    <button
                      type="submit"
                      className="text-xs text-red-600/70 hover:text-red-600"
                    >
                      Remove
                    </button>
                  </ActionResultForm>
                </div>
                </div>
                {/* Move this one learner — allowed on a locked team. */}
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-semibold text-navy/60 hover:text-navy">
                    Move to another team
                  </summary>
                  <ActionResultForm
                    action={moveMemberAction}
                    className="mt-2 space-y-2"
                  >
                    <input type="hidden" name="delegate_id" value={m.delegate_id} />
                    <div className="flex flex-wrap gap-2">
                      <select
                        name="to_team_id"
                        required
                        defaultValue=""
                        className="flex-1 min-w-[200px] px-3 py-2 border border-navy/20 rounded-md text-sm bg-white"
                      >
                        <option value="" disabled>
                          — pick the new team —
                        </option>
                        {otherTeams.map((t) => (
                          <option
                            key={t.id}
                            value={t.id}
                            disabled={t.members >= TEAM_SIZE_MAX}
                          >
                            {t.team_name} ({t.members}/{TEAM_SIZE_MAX}
                            {t.members >= TEAM_SIZE_MAX ? ", full" : ""}
                            {t.is_frozen ? ", locked" : ""})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        name="reason"
                        maxLength={500}
                        placeholder="Why (optional)"
                        className="flex-1 min-w-[160px] px-3 py-2 border border-navy/20 rounded-md text-sm bg-white"
                      />
                      <button
                        type="submit"
                        className="px-3 py-2 rounded-md border-2 border-navy text-navy text-xs font-semibold hover:bg-navy hover:text-ivory"
                      >
                        Move
                      </button>
                    </div>
                    <p className="text-xs text-navy/50">
                      Works even if a team is locked. A captain can only be
                      moved after you make someone else captain. Your name and
                      the reason are recorded.{" "}
                      <Link
                        href={`/yi-future/chapter/delegates/${m.delegate_id}/edit`}
                        className="underline hover:text-navy"
                      >
                        Wrong chapter? Move to another chapter
                      </Link>
                    </p>
                  </ActionResultForm>
                </details>
              </li>
            ))}
          </ul>
        )}

        {team.team_members.length < TEAM_SIZE_MAX && (
          <ActionResultForm
            action={inviteMemberAction}
            className="flex flex-wrap gap-2 pt-3 border-t border-navy/10"
          >
            <select
              name="delegate_id"
              required
              defaultValue=""
              className="flex-1 px-3 py-2 border border-navy/20 rounded-md text-sm bg-white"
            >
              <option value="" disabled>
                — pick a delegate —
              </option>
              {delegates
                .filter(
                  (d) =>
                    !memberIds.has(d.id) && d.team_members.length === 0
                )
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name} {d.email && `(${d.email})`}
                  </option>
                ))}
            </select>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-navy text-ivory text-sm font-semibold hover:bg-navy-dark"
            >
              Invite
            </button>
          </ActionResultForm>
        )}

        {/* Add without waiting for acceptance. Invite above needs the student to
            accept, which is right for onboarding and wrong on event day — and it
            deadlocks an empty team, because inviting needs a captain and a
            captain must already be a member. Recorded via placeDelegateDirectly. */}
        {team.team_members.length < TEAM_SIZE_MAX && !team.is_frozen && (
          <ActionResultForm
            action={directAddAction}
            className="mt-3 pt-3 border-t border-navy/10 space-y-2"
          >
            <div className="text-xs font-semibold text-navy">
              Add straight away, without an invitation
            </div>
            <p className="text-xs text-navy/60">
              Puts the delegate on this team immediately — they do not have to
              accept anything. Use this when the student is here and needs to be
              scoreable now. Your name and the reason are recorded.
            </p>
            <div className="flex flex-wrap gap-2">
              <select
                name="delegate_id"
                required
                defaultValue=""
                className="flex-1 min-w-[220px] px-3 py-2 border border-navy/20 rounded-md text-sm bg-white"
              >
                <option value="" disabled>
                  — pick a delegate —
                </option>
                {delegates
                  .filter(
                    (d) => !memberIds.has(d.id) && d.team_members.length === 0
                  )
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name} {d.email && `(${d.email})`}
                    </option>
                  ))}
              </select>
              <input
                type="text"
                name="reason"
                maxLength={200}
                placeholder="Why (optional) — e.g. present at the final"
                className="flex-1 min-w-[200px] px-3 py-2 border border-navy/20 rounded-md text-sm bg-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-md border-2 border-navy text-navy text-sm font-semibold hover:bg-navy hover:text-ivory"
              >
                Add now
              </button>
            </div>
          </ActionResultForm>
        )}
      </section>

      {/* Problem */}
      <section className="bg-white border border-navy/10 rounded-lg p-5">
        <div className="flex items-start justify-between mb-3">
          <h3 className="text-sm font-bold text-navy">Problem statement</h3>
          {team.problem_statement_id && (
            <ActionResultForm action={clearProblemAction}>
              <button
                type="submit"
                className="text-xs text-red-600/70 hover:text-red-600"
              >
                Clear pick
              </button>
            </ActionResultForm>
          )}
        </div>

        {team.problem_statements ? (
          <div className="p-3 rounded border-2 border-yi-gold/30 bg-yi-gold/5">
            <div className="font-bold text-navy">
              {team.problem_statements.title}
            </div>
            <p className="mt-1 text-sm text-navy/70">
              {team.problem_statements.short_description}
            </p>
          </div>
        ) : (
          <ActionResultForm action={pickProblemAction} className="space-y-3">
            {/* Track legend — all 4 tracks the chapter can allocate from */}
            {problemsByTrack.length > 0 && (
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-navy/60">
                {problemsByTrack.map((g) => (
                  <span key={g.trackId} className="flex items-center gap-1.5">
                    <TrackIcon
                      icon={g.trackIcon}
                      name={g.trackName}
                      size={16}
                      className="inline-block"
                    />
                    {g.trackName}
                  </span>
                ))}
              </div>
            )}
            <select
              name="problem_id"
              required
              defaultValue=""
              className="w-full px-3 py-2 border border-navy/20 rounded-md text-sm bg-white"
            >
              <option value="" disabled>
                — pick a problem —
              </option>
              {problemsByTrack.map((g) => (
                <optgroup
                  key={g.trackId}
                  label={`${trackIconText(g.trackIcon)} ${g.trackName}`}
                >
                  {g.items.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-navy text-ivory text-sm font-semibold hover:bg-navy-dark"
              >
                Pick problem
              </button>
            </div>
            {problems.length === 0 && (
              <p className="text-xs text-navy/50">
                No active problems available. National admin needs to add
                some.
              </p>
            )}
          </ActionResultForm>
        )}
      </section>

      {/* Danger zone */}
      <section className="bg-white border border-red-200 rounded-lg p-5">
        <h3 className="text-sm font-bold text-red-600 mb-2">Danger zone</h3>
        <ActionResultForm action={deleteTeamAction}>
          <button
            type="submit"
            className="text-xs font-semibold text-red-600 hover:text-red-700"
          >
            Delete team
          </button>
        </ActionResultForm>
        <p className="mt-1 text-xs text-navy/50">
          All members will be freed up to join another team. Submissions
          cannot be recovered.
        </p>
      </section>
    </div>
  );
}
