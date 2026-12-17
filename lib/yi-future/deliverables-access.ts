// Who may change a team's Deliverables (save a draft, submit, attach or
// remove a file).
//
// The rule is CURRENT MEMBERSHIP: the caller must have a team_members row on
// that team. The team's `leader_delegate_id` mark never grants access on its
// own, because removing someone from a team (actions/members.ts removeMember)
// clears `captain_id` but leaves `leader_delegate_id` pointing at them. Before
// this rule, a delegate taken off a team but still recorded as its leader could
// keep changing its Deliverables (found in the review of closed PR #1051).
//
// The team's current captain also counts. A team made by chapter placement
// names its captain before that captain has a member row, and the captain mark
// is trustworthy: every path that takes a captain off a team clears
// `captain_id` (removeMember), a captain cannot leave or remove themselves, and
// setTeamCaptain only names someone who already has a member row.
//
// This only answers "is this delegate on this team". Who sees the Deliverables
// page (captain only, Director's decision 11 Sep) is decided by that page and
// is not changed here.

export type DeliverablesAccessFacts = {
  delegateId: string;
  captainId: string | null;
  isMember: boolean;
};

export function canEditTeamDeliverables(f: DeliverablesAccessFacts): boolean {
  if (f.isMember) return true;
  return f.captainId !== null && f.captainId === f.delegateId;
}

// The service client's `future` schema is outside the generated types for
// some tables; same loose-client pattern as the callers.
type AnyClient = any;

/** Reads the facts for one team and applies the rule. A failed read refuses. */
export async function checkDeliverablesAccess(
  svc: AnyClient,
  teamId: string,
  delegateId: string
): Promise<{ ok: true } | { ok: false; reason: "no_team" | "not_member" | "lookup_failed" }> {
  const { data: team, error: teamErr } = await svc
    .schema("future")
    .from("teams")
    .select("id, captain_id")
    .eq("id", teamId)
    .maybeSingle();
  if (teamErr) return { ok: false, reason: "lookup_failed" };
  if (!team) return { ok: false, reason: "no_team" };

  const { data: member, error: memErr } = await svc
    .schema("future")
    .from("team_members")
    .select("delegate_id")
    .eq("team_id", teamId)
    .eq("delegate_id", delegateId)
    .maybeSingle();
  if (memErr) return { ok: false, reason: "lookup_failed" };

  const allowed = canEditTeamDeliverables({
    delegateId,
    captainId: (team as { captain_id: string | null }).captain_id,
    isMember: Boolean(member),
  });
  return allowed ? { ok: true } : { ok: false, reason: "not_member" };
}
