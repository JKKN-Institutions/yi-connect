/**
 * Self-test for who may change a team's Deliverables.
 * Run ad-hoc: npx tsx lib/yi-future/__tests__/deliverables-access.test.ts
 * (Same ad-hoc harness style as invite-error-codes.test.ts — no runner is installed.)
 *
 * The defect this guards: a delegate taken off a team but still recorded as its
 * leader could keep saving, submitting and uploading for it. The checker in the
 * submission actions needs a live session and database, so the rule lives in a
 * pure function and the rule is what is tested here.
 */

import { canEditTeamDeliverables } from "../deliverables-access";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

function test(name: string, fn: () => void) {
  console.log(`\n▶ ${name}`);
  try {
    fn();
    console.log(`  PASS`);
  } catch (e) {
    console.error(`  FAIL: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}

const ME = "me";

test("a current member may edit", () => {
  assert(
    canEditTeamDeliverables({ delegateId: ME, captainId: "other", isMember: true }),
    "ordinary member on a 3-person team"
  );
  assert(
    canEditTeamDeliverables({ delegateId: ME, captainId: ME, isMember: true }),
    "captain who is a member"
  );
});

test("the leader mark alone never grants access (the #1051 review finding)", () => {
  // removeMember clears captain_id but leaves leader_delegate_id: the removed
  // delegate is not a member, not the captain, and the team still has members.
  assert(
    !canEditTeamDeliverables({ delegateId: ME, captainId: "other", isMember: false }),
    "removed leader of a team that still has members is refused"
  );
  assert(
    !canEditTeamDeliverables({ delegateId: ME, captainId: null, isMember: false }),
    "removed leader of an emptied team with no captain is refused"
  );
});

test("the current captain may edit without a member row (placement teams)", () => {
  assert(
    canEditTeamDeliverables({ delegateId: ME, captainId: ME, isMember: false }),
    "placement captain who has not accepted their own invite yet"
  );
});

test("a team with no captain grants nobody access through the captain path", () => {
  assert(
    !canEditTeamDeliverables({ delegateId: ME, captainId: null, isMember: false }),
    "no captain, not a member"
  );
});

test("a stranger is refused", () => {
  assert(
    !canEditTeamDeliverables({ delegateId: ME, captainId: "other", isMember: false }),
    "not a member, not captain"
  );
});
