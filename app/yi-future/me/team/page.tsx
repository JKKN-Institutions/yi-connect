import Link from "next/link";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/yi-future/supabase/server";
import { readSession } from "@/app/yi-future/actions/auth";
import {
  freezeTeam,
  setLeader,
  pickProblemAsDelegate,
  clearProblemAsDelegate,
  createTeamAsDelegate,
  sendInvite,
} from "@/app/yi-future/actions/team-invites";
import {
  RenameTeamForm,
  LeaveTeamButton,
  DeleteTeamButton,
  RemoveMemberButton,
  CancelInviteButton,
} from "@/components/yi-future/TeamSelfService";
import { RequestUnlockForm } from "@/components/yi-future/RequestUnlockForm";
import { TEAM_SIZE_MIN, TEAM_SIZE_MAX } from "@/lib/yi-future/constants";
import { isInviteExpired } from "@/lib/yi-future/invite-expiry";
import { TrackIcon, trackIconText } from "@/components/yi-future/TrackIcon";
import { SubmitButton } from "@/components/yi-future/SubmitButton";
import { ResultForm } from "@/components/yi-future/ResultForm";

type TeamView = {
  id: string;
  edition_id: string;
  chapter_id: string;
  team_name: string;
  status: string | null;
  captain_id: string | null;
  leader_delegate_id: string | null;
  is_frozen: boolean | null;
  frozen_at: string | null;
  problem_statement_id: string | null;
  problem_statements: { title: string; short_description: string } | null;
  team_members: {
    delegate_id: string;
    role_in_team: string | null;
    delegates: { full_name: string; email: string | null };
  }[];
};

type Problem = {
  id: string;
  title: string;
  short_description: string;
  full_description: string | null;
  display_order: number | null;
  tracks: {
    id: string;
    name: string;
    icon: string | null;
    color_hex: string | null;
    display_order: number | null;
  } | null;
};

type TrackBucket = {
  id: string;
  name: string;
  icon: string | null;
  colorHex: string;
  displayOrder: number;
  items: Problem[];
};

async function getMyTeam(delegateId: string): Promise<TeamView | null> {
  const svc = await createServiceClient();

  const { data: membership } = await svc
    .schema("future")
    .from("team_members")
    .select("team_id")
    .eq("delegate_id", delegateId)
    .limit(1)
    .maybeSingle();
  if (!membership) return null;

  const teamId = (membership as { team_id: string }).team_id;

  const { data } = await svc
    .schema("future")
    .from("teams")
    .select(
      "id, edition_id, chapter_id, team_name, status, captain_id, leader_delegate_id, is_frozen, frozen_at, problem_statement_id, problem_statements(title, short_description), team_members(delegate_id, role_in_team, delegates(full_name, email))"
    )
    .eq("id", teamId)
    .maybeSingle();
  return (data as unknown as TeamView) ?? null;
}

type AvailableDelegate = {
  id: string;
  full_name: string;
  pendingInviteId: string | null;
};

async function getAvailableDelegates(
  chapterId: string,
  editionId: string,
  teamId: string,
  myId: string
): Promise<AvailableDelegate[]> {
  const svc = await createServiceClient();

  const { data: allDelegates } = await svc
    .schema("future")
    .from("delegates")
    .select("id, full_name, team_members(team_id)")
    .eq("chapter_id", chapterId)
    .eq("edition_id", editionId)
    .eq("is_active", true)
    .order("full_name", { ascending: true });

  const delegates = (allDelegates ?? []) as unknown as {
    id: string;
    full_name: string;
    team_members: { team_id: string }[];
  }[];

  // Get pending invites for this team
  const { data: pending } = await (svc as any)
    .schema("future")
    .from("team_invitations")
    .select("id, invited_delegate_id, created_at")
    .eq("team_id", teamId)
    .eq("status", "pending");
  // Only still-valid pending invites count as "invite sent" — an expired one
  // can be re-sent, so the delegate appears invitable again.
  const pendingByDelegate = new Map(
    (
      (pending ?? []) as {
        id: string;
        invited_delegate_id: string;
        created_at: string;
      }[]
    )
      .filter((r) => !isInviteExpired(r.created_at))
      .map((r) => [r.invited_delegate_id, r.id] as const)
  );

  return delegates
    .filter((d) => d.id !== myId && d.team_members.length === 0)
    .map((d) => ({
      id: d.id,
      full_name: d.full_name,
      pendingInviteId: pendingByDelegate.get(d.id) ?? null,
    }));
}

// Future 6.0 runs all 4 tracks at every chapter, so the captain picks from the
// full edition catalog (12 problems) — NOT a chapter-scoped single-track subset.
async function getEditionProblems(editionId: string): Promise<Problem[]> {
  const svc = await createServiceClient();

  const { data } = await svc
    .schema("future")
    .from("problem_statements")
    .select(
      "id, title, short_description, full_description, display_order, tracks!inner(id, name, icon, color_hex, display_order, edition_id)"
    )
    .eq("is_active", true)
    .eq("tracks.edition_id", editionId)
    .order("display_order", { ascending: true });
  return (data as unknown as Problem[]) ?? [];
}

// Group the flat problem list into track buckets ordered by track display_order,
// with problems inside each bucket ordered by their own display_order.
function bucketByTrack(problems: Problem[]): TrackBucket[] {
  const tracksMap = new Map<string, TrackBucket>();
  for (const p of problems) {
    if (!p.tracks) continue;
    const key = p.tracks.id;
    if (!tracksMap.has(key)) {
      tracksMap.set(key, {
        id: p.tracks.id,
        name: p.tracks.name,
        icon: p.tracks.icon,
        colorHex: p.tracks.color_hex ?? "#1a1a3e",
        displayOrder: p.tracks.display_order ?? 0,
        items: [],
      });
    }
    tracksMap.get(key)!.items.push(p);
  }
  const buckets = Array.from(tracksMap.values()).sort(
    (a, b) => a.displayOrder - b.displayOrder
  );
  for (const tr of buckets) {
    tr.items.sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
  }
  return buckets;
}

export default async function MyTeamPage() {
  const session = await readSession();
  if (!session || session.type !== "delegate") redirect("/yi-future/join");

  const team = await getMyTeam(session.id);
  if (!team) {
    async function createAction(formData: FormData) {
      "use server";
      const name = String(formData.get("team_name") ?? "").trim();
      await createTeamAsDelegate(name);
    }

    return (
      <div className="space-y-5">
        <div>
          <Link
            href="/yi-future/me"
            className="text-xs font-semibold tracking-widest text-navy/50 hover:text-navy uppercase"
          >
            ← Dashboard
          </Link>
          <h2 className="mt-1 text-2xl font-bold text-navy">My team</h2>
        </div>

        {/* Create team */}
        <section className="bg-white border border-navy/10 rounded-lg p-6">
          <div className="text-center mb-5">
            <div className="text-4xl mb-2">🚀</div>
            <h3 className="text-lg font-bold text-navy">
              Start your own team
            </h3>
            <p className="mt-1 text-sm text-navy/60">
              Pick a name, become the captain, then invite up to 4 members from your chapter.
            </p>
          </div>
          <form action={createAction} className="max-w-md mx-auto flex gap-2">
            <input
              name="team_name"
              required
              placeholder="e.g. Green Innovators"
              maxLength={80}
              className="flex-1 px-3 py-2 border border-navy/20 rounded-md text-sm"
            />
            <button
              type="submit"
              className="px-5 py-2 rounded-md bg-[#F5A623] text-navy text-sm font-bold hover:bg-[#F5A623]/90"
            >
              Create team
            </button>
          </form>
        </section>

        {/* Or check invites */}
        <section className="bg-navy/5 border border-navy/10 rounded-lg p-5 text-center">
          <p className="text-sm text-navy/60">
            Already invited by someone?{" "}
            <Link
              href="/yi-future/me/team/invites"
              className="font-semibold text-navy hover:text-yi-gold"
            >
              Check your invitations →
            </Link>
          </p>
        </section>
      </div>
    );
  }

  const isCaptain = team.captain_id === session.id;
  const isLeader = team.leader_delegate_id === session.id;
  const isFrozen = team.is_frozen === true;
  const canInvite = !isFrozen && team.team_members.length < TEAM_SIZE_MAX;

  // Open unlock request (BUG-494) — shown to the captain while it waits.
  let openUnlockRequest: { created_at: string } | null = null;
  if (isFrozen) {
    const svc = await createServiceClient();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: req } = await (svc as any)
      .schema("future")
      .from("team_unlock_requests")
      .select("created_at")
      .eq("team_id", team.id)
      .eq("status", "open")
      .maybeSingle();
    openUnlockRequest = (req as { created_at: string } | null) ?? null;
  }

  const availableDelegates = canInvite
    ? await getAvailableDelegates(team.chapter_id, team.edition_id, team.id, session.id)
    : [];

  const problems = await getEditionProblems(team.edition_id);
  const trackBuckets = bucketByTrack(problems);

  // Each action returns the server's answer so ResultForm can show it; these
  // used to throw it away, so a refusal looked like a dead button.
  async function inviteAction(formData: FormData) {
    "use server";
    const toDelegateId = String(formData.get("to_delegate_id") ?? "");
    return sendInvite({ teamId: team!.id, toDelegateId });
  }

  async function pickProblemAction(formData: FormData) {
    "use server";
    const pid = String(formData.get("problem_id") ?? "");
    if (!pid) {
      return { ok: false as const, error: "Choose a problem above first." };
    }
    return pickProblemAsDelegate(team!.id, pid);
  }

  async function clearProblemAction() {
    "use server";
    return clearProblemAsDelegate(team!.id);
  }

  async function freezeAction() {
    "use server";
    return freezeTeam(team!.id);
  }

  async function setLeaderAction(formData: FormData) {
    "use server";
    const newLeader = String(formData.get("leader_delegate_id") ?? "");
    if (!newLeader) {
      return { ok: false as const, error: "Pick a team member as leader first." };
    }
    return setLeader(team!.id, newLeader);
  }

  const leaderMember = team.team_members.find(
    (m) => m.delegate_id === team.leader_delegate_id
  );
  const leaderName =
    leaderMember?.delegates.full_name ??
    team.team_members.find((m) => m.delegate_id === team.captain_id)?.delegates
      .full_name ??
    null;

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/yi-future/me"
          className="text-xs font-semibold tracking-widest text-navy/50 hover:text-navy uppercase"
        >
          ← Dashboard
        </Link>
        <h2 className="mt-1 text-2xl font-bold text-navy flex items-center gap-2">
          {team.team_name}
          {isFrozen && (
            <span className="px-2 py-0.5 rounded-full bg-yi-green/15 text-yi-green text-[11px] font-bold uppercase tracking-wider">
              Confirmed ✓
            </span>
          )}
        </h2>
        <p className="mt-1 text-sm text-navy/60">
          {isCaptain ? "You are the captain." : "You are a team member."}
        </p>
        <div className="mt-2 flex flex-wrap gap-3 text-xs">
          <Link
            href="/yi-future/me/team/directory"
            className="font-semibold text-navy hover:text-yi-gold"
          >
            Chapter directory →
          </Link>
          <Link
            href="/yi-future/me/team/invites"
            className="font-semibold text-navy hover:text-yi-gold"
          >
            My invitations →
          </Link>
        </div>
      </div>

      {/* Request unlock (captain of a frozen team — BUG-494) */}
      {isFrozen && isCaptain && (
        <section className="bg-[#F5A623]/10 border-2 border-[#F5A623]/40 rounded-lg p-5">
          <h3 className="text-sm font-bold text-navy mb-1">
            Need to change something?
          </h3>
          {openUnlockRequest ? (
            <p className="text-sm text-navy/70">
              <span className="font-semibold text-yi-green">
                Unlock request sent
              </span>{" "}
              on{" "}
              {new Date(openUnlockRequest.created_at).toLocaleDateString(
                undefined,
                { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }
              )}
              . Your chapter admin will see it on their Teams page — once they
              unlock the team you can edit members, invites and the problem
              statement again.
            </p>
          ) : (
            <>
              <p className="text-xs text-navy/60 mb-3">
                Your team is submitted and locked. Ask your chapter admin to
                unlock it — they&apos;ll see your request right on their Teams
                page.
              </p>
              <RequestUnlockForm teamId={team.id} />
            </>
          )}
        </section>
      )}

      {/* Team name (captain only) */}
      {isCaptain && (
        <section className="bg-white border border-navy/10 rounded-lg p-5">
          <h3 className="text-sm font-bold text-navy mb-3">Team name</h3>
          {isFrozen ? (
            <p className="text-xs text-navy/50 italic">
              Team is submitted — the name is locked. Ask your chapter admin if
              it must change.
            </p>
          ) : (
            <RenameTeamForm teamId={team.id} defaultName={team.team_name} />
          )}
        </section>
      )}

      {/* Members */}
      <section className="bg-white border border-navy/10 rounded-lg p-5">
        <h3 className="text-sm font-bold text-navy mb-3">
          Members ({team.team_members.length}/{TEAM_SIZE_MAX})
        </h3>
        {team.team_members.length < TEAM_SIZE_MIN && (
          <div className="mb-3 p-2 rounded bg-yi-saffron/10 text-yi-saffron text-xs font-semibold">
            Need at least {TEAM_SIZE_MIN} members.
          </div>
        )}
        <ul className="space-y-1 text-sm">
          {team.team_members.map((m) => (
            <li
              key={m.delegate_id}
              className="flex items-center justify-between p-2 border border-navy/10 rounded"
            >
              <div>
                <div className="font-semibold text-navy">
                  {m.delegates.full_name}
                  {m.delegate_id === session.id && (
                    <span className="ml-1 text-xs text-navy/40">(you)</span>
                  )}
                </div>
                {isCaptain && m.delegates.email && (
                  <div className="text-xs text-navy/50">{m.delegates.email}</div>
                )}
              </div>
              <div className="flex items-center gap-2">
                {m.delegate_id === team.captain_id && (
                  <span className="text-[10px] font-semibold text-yi-gold">
                    CAPTAIN
                  </span>
                )}
                {m.delegate_id === team.leader_delegate_id &&
                  m.delegate_id !== team.captain_id && (
                    <span className="text-[10px] font-semibold text-yi-green">
                      LEADER
                    </span>
                  )}
                {isCaptain && !isFrozen && m.delegate_id !== session.id && (
                  <RemoveMemberButton
                    teamId={team.id}
                    delegateId={m.delegate_id}
                    memberName={m.delegates.full_name}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Invite members — inline list of available chapter delegates */}
      {canInvite && availableDelegates.length > 0 && (
        <section className="bg-white border border-navy/10 rounded-lg p-5">
          <h3 className="text-sm font-bold text-navy mb-1">
            Invite members
          </h3>
          <p className="text-xs text-navy/50 mb-3">
            {availableDelegates.length} delegate{availableDelegates.length !== 1 ? "s" : ""} available in your chapter
          </p>
          <ul className="space-y-1">
            {availableDelegates.map((d) => (
              <li
                key={d.id}
                className="flex items-center justify-between p-2 border border-navy/10 rounded"
              >
                <span className="font-semibold text-navy text-sm">
                  {d.full_name}
                </span>
                {d.pendingInviteId ? (
                  <span className="flex items-center gap-2">
                    <span className="text-[10px] font-semibold text-yi-gold uppercase tracking-wider">
                      Invite sent
                    </span>
                    <CancelInviteButton inviteId={d.pendingInviteId} />
                  </span>
                ) : (
                  <ResultForm
                    action={inviteAction}
                    className="text-right"
                    feedbackClassName="mt-1 text-[11px] font-semibold max-w-[14rem]"
                  >
                    <input type="hidden" name="to_delegate_id" value={d.id} />
                    <SubmitButton
                      pendingText="Sending..."
                      className="px-3 py-1 rounded-md bg-navy text-ivory text-xs font-semibold hover:bg-navy-dark"
                    >
                      Invite
                    </SubmitButton>
                  </ResultForm>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {canInvite && availableDelegates.length === 0 && !isFrozen && (
        <section className="bg-navy/5 border border-navy/10 rounded-lg p-4 text-center text-xs text-navy/50">
          No other delegates available to invite in your chapter yet.
        </section>
      )}

      {/* Explicit reasons when inviting is off (BUG-475): a vanished section
          reads as "there is no option to send team invite". */}
      {isFrozen && (
        <section className="bg-navy/5 border border-navy/10 rounded-lg p-4 text-center text-xs text-navy/50">
          Invites are locked — the team is submitted.
          {isCaptain
            ? " Use “Request unlock” above if you need to add members."
            : " Ask your captain or chapter admin if members must change."}
        </section>
      )}
      {!isFrozen && team.team_members.length >= TEAM_SIZE_MAX && (
        <section className="bg-navy/5 border border-navy/10 rounded-lg p-4 text-center text-xs text-navy/50">
          Your team is at the maximum of {TEAM_SIZE_MAX} members — no more
          invites can be sent.
        </section>
      )}

      {/* Problem statement — always visible */}
      {!isFrozen && (
        <section className="bg-white border border-navy/10 rounded-lg p-5">
          <div className="flex items-start justify-between mb-3">
            <h3 className="text-sm font-bold text-navy">Problem statement</h3>
            {team.problem_statement_id && (isCaptain || isLeader) && (
              <ResultForm
                action={clearProblemAction}
                className="text-right"
                feedbackClassName="mt-1 text-[11px] font-semibold max-w-[14rem]"
              >
                <SubmitButton
                  pendingText="Clearing..."
                  className="text-xs text-red-600/70 hover:text-red-600"
                >
                  Re-pick
                </SubmitButton>
              </ResultForm>
            )}
          </div>
          {team.problem_statements ? (
            <div className="p-4 rounded-xl border-2 border-[#F5A623]/40 bg-gradient-to-br from-[#F5A623]/5 to-white">
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#F5A623] mb-1">
                Selected
              </div>
              <div className="font-bold text-navy text-lg">
                {team.problem_statements.title}
              </div>
              <p className="mt-1 text-sm text-navy/60">
                {team.problem_statements.short_description}
              </p>
            </div>
          ) : problems.length === 0 ? (
            <p className="text-sm text-navy/50 italic">
              No active problems yet. Check back after your chapter assignment is
              live.
            </p>
          ) : (
            <ResultForm
              action={pickProblemAction}
              className="space-y-6"
              feedbackClassName="text-sm font-semibold text-right"
            >
              <p className="text-sm text-navy/60">
                Future 6.0 runs all 4 tracks at every chapter. Choose the one
                problem your team will work on for the next 90 days from the full
                catalog below — read each carefully; you can re-pick later if
                needed.
              </p>
              {trackBuckets.map((tr) => (
                <div key={tr.id} className="space-y-3">
                  <div
                    className="flex items-center gap-2 border-l-4 pl-3 py-1"
                    style={{ borderLeftColor: tr.colorHex }}
                  >
                    <TrackIcon
                      icon={tr.icon}
                      name={tr.name}
                      size={28}
                      className="shrink-0"
                    />
                    <h4
                      className="text-sm font-bold uppercase tracking-widest"
                      style={{ color: tr.colorHex }}
                    >
                      {tr.name}
                    </h4>
                  </div>
                  {tr.items.map((p) => {
                    const color = tr.colorHex;
                    return (
                      <label
                        key={p.id}
                        className="group block border-2 rounded-xl overflow-hidden cursor-pointer transition-all hover:shadow-md has-[:checked]:border-[#F5A623] has-[:checked]:shadow-lg border-navy/10"
                      >
                        <input
                          type="radio"
                          name="problem_id"
                          value={p.id}
                          required
                          className="sr-only"
                        />
                        <div className="p-4">
                          <div className="flex items-start gap-3">
                            <div className="flex-1 min-w-0">
                              <h5 className="font-bold text-navy text-base">
                                {p.title}
                              </h5>
                              <p className="mt-1.5 text-sm text-navy/60 leading-relaxed">
                                {p.short_description}
                              </p>
                            </div>
                            <div className="shrink-0 w-5 h-5 rounded-full border-2 border-navy/20 group-has-[:checked]:border-[#F5A623] group-has-[:checked]:bg-[#F5A623] flex items-center justify-center mt-1">
                              <div className="w-2 h-2 rounded-full bg-white opacity-0 group-has-[:checked]:opacity-100" />
                            </div>
                          </div>
                          {p.full_description && (
                            <details className="mt-3">
                              <summary className="text-xs font-semibold cursor-pointer hover:text-[#F5A623]" style={{ color }}>
                                Read full description
                              </summary>
                              <div className="mt-2 p-3 rounded-lg bg-navy/5 text-xs text-navy/70 whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                                {p.full_description}
                              </div>
                            </details>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              ))}
              <div className="flex justify-end pt-2">
                <SubmitButton
                  pendingText="Saving..."
                  className="px-6 py-2.5 rounded-xl bg-[#F5A623] text-navy text-sm font-bold hover:bg-[#F5A623]/90 shadow-md hover:shadow-lg transition-all"
                >
                  Pick this problem
                </SubmitButton>
              </div>
            </ResultForm>
          )}
        </section>
      )}

      {/* PS shown when frozen (read-only) */}
      {isFrozen && team.problem_statements && (
        <section className="bg-white border border-navy/10 rounded-lg p-5">
          <h3 className="text-sm font-bold text-navy mb-2">Problem statement</h3>
          <div className="p-3 rounded border-2 border-yi-gold/30 bg-yi-gold/5">
            <div className="font-bold text-navy">{team.problem_statements.title}</div>
            <p className="mt-1 text-sm text-navy/70">{team.problem_statements.short_description}</p>
          </div>
          <p className="mt-2 text-xs text-navy/50">Team is submitted — problem statement is locked.</p>
        </section>
      )}

      {/* Leader designation (captain-only) */}
      {isCaptain && (
        <section className="bg-white border border-navy/10 rounded-lg p-5">
          <h3 className="text-sm font-bold text-navy mb-1">Team leader</h3>
          <p className="text-xs text-navy/60 mb-3">
            Leader:{" "}
            <span className="font-semibold text-navy">
              {leaderName ?? "— not yet set"}
            </span>
          </p>
          {!isFrozen && (
            <ResultForm action={setLeaderAction}>
              <div className="flex gap-2">
              <select
                name="leader_delegate_id"
                defaultValue={
                  team.leader_delegate_id ?? team.captain_id ?? ""
                }
                className="flex-1 px-3 py-2 border border-navy/20 rounded-md text-sm bg-white"
              >
                <option value="">— pick leader —</option>
                {team.team_members.map((m) => (
                  <option key={m.delegate_id} value={m.delegate_id}>
                    {m.delegates.full_name}
                  </option>
                ))}
              </select>
              <SubmitButton
                pendingText="Updating..."
                className="px-4 py-2 rounded-md bg-navy text-ivory text-sm font-semibold hover:bg-navy-dark"
              >
                Change leader
              </SubmitButton>
              </div>
            </ResultForm>
          )}
          {isFrozen && (
            <p className="text-xs text-navy/50 italic">
              Team is confirmed — leader can&apos;t be changed.
            </p>
          )}
        </section>
      )}

      {/* Freeze team (captain/leader only) */}
      {(isCaptain || isLeader) && (
        <section className="bg-white border border-navy/10 rounded-lg p-5">
          <h3 className="text-sm font-bold text-navy mb-1">Submit &amp; lock team</h3>
          {isFrozen ? (
            <p className="text-xs text-navy/60">
              This team was confirmed
              {team.frozen_at && (
                <>
                  {" on "}
                  {new Date(team.frozen_at).toLocaleDateString(undefined, { timeZone: "Asia/Kolkata",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </>
              )}
              . Members and invites are locked.
            </p>
          ) : (
            <>
              <p className="text-xs text-navy/60 mb-3">
                When you&apos;re done adding members and have picked a problem
                statement, submit to lock your team. After submission, nothing
                can be changed.
              </p>
              {!team.problem_statement_id && (
                <p className="text-xs text-yi-saffron font-semibold mb-3">
                  Pick a problem statement above before submitting.
                </p>
              )}
              <details className="group">
                <summary
                  className={`cursor-pointer list-none inline-block px-4 py-2 rounded-md text-sm font-bold select-none ${
                    team.problem_statement_id
                      ? "bg-[#F5A623] text-navy hover:opacity-90"
                      : "bg-navy/20 text-navy/40 cursor-not-allowed"
                  }`}
                >
                  Submit &amp; lock team…
                </summary>
                {team.problem_statement_id && (
                  <div className="mt-3 p-3 rounded-md bg-red-50 border border-red-200 space-y-2">
                    <p className="text-sm font-semibold text-navy">
                      This is final. Team members, captain, and problem statement
                      will all be locked. Continue?
                    </p>
                    <ResultForm action={freezeAction}>
                      <SubmitButton
                        pendingText="Locking..."
                        className="px-4 py-2 rounded-md bg-red-600 text-white text-sm font-bold hover:bg-red-700"
                      >
                        Yes, submit and lock
                      </SubmitButton>
                    </ResultForm>
                  </div>
                )}
              </details>
            </>
          )}
        </section>
      )}

      {/* Leave team (non-captain members) */}
      {!isCaptain && (
        <section className="bg-white border border-navy/10 rounded-lg p-5">
          <h3 className="text-sm font-bold text-navy mb-1">Leave team</h3>
          {isFrozen ? (
            <p className="text-xs text-navy/50 italic">
              Team is submitted and locked — ask your chapter admin to unlock
              it if you need to leave.
            </p>
          ) : (
            <>
              <p className="text-xs text-navy/60 mb-3">
                Joined by mistake or want to switch teams? You can leave while
                the team is not yet submitted.
              </p>
              <LeaveTeamButton />
            </>
          )}
        </section>
      )}

      {/* Delete team (captain) */}
      {isCaptain && (
        <section className="bg-white border border-red-200 rounded-lg p-5">
          <h3 className="text-sm font-bold text-red-600 mb-1">Delete team</h3>
          {isFrozen ? (
            <p className="text-xs text-navy/50 italic">
              Team is submitted and locked — ask your chapter admin if it
              really needs to be deleted.
            </p>
          ) : (
            <>
              <p className="text-xs text-navy/60 mb-3">
                Created this team by mistake? Deleting it frees you and all
                members to join or create other teams. Teams that already have
                evaluations or submissions can&apos;t be deleted.
              </p>
              <DeleteTeamButton teamId={team.id} teamName={team.team_name} />
            </>
          )}
        </section>
      )}
    </div>
  );
}
