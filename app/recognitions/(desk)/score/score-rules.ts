import type { Phase } from "@/lib/recognitions/phase";
import { earlyTestOpen, isPast } from "@/lib/recognitions/phase";
import type { CycleRow, NominationOrigin } from "@/lib/recognitions/types";
import { isNlAdded } from "@/lib/recognitions/check-rules";

/**
 * When may an evaluator write Stage 1 marks or flags? Shared by the sheet
 * page and the server actions so both always agree.
 *   open      phase is stage1 AND the Stage 1 deadline has not passed
 *   notYet    nominations are still open (or the cycle is being set up)
 *   closed    stage1 but the deadline passed
 *   over      a later phase — everything is read-only
 */
export type ScoringWindow =
  | { state: "open" }
  | { state: "notYet" }
  | { state: "closed" }
  | { state: "over" };

export function scoringWindow(
  phase: Phase,
  cycle: Pick<CycleRow, "stage1_deadline">,
  now: Date = new Date()
): ScoringWindow {
  // Early test scoring: see EARLY_TEST_SCORING_UNTIL in lib/recognitions/phase.ts.
  if (phase === "nominations" && earlyTestOpen(now)) return { state: "open" };
  if (phase === "setup" || phase === "nominations") return { state: "notYet" };
  if (phase !== "stage1") return { state: "over" };
  if (isPast(cycle.stage1_deadline)) return { state: "closed" };
  return { state: "open" };
}

/**
 * The window for ONE nomination. A chapter National Leadership added
 * (recognitions_03) is scored during re-evaluation, until the cycle's
 * re-evaluation deadline; every other nomination follows scoringWindow.
 * Used by the sheet page and the score actions so both always agree.
 */
export function nominationScoringWindow(
  phase: Phase,
  cycle: Pick<CycleRow, "stage1_deadline" | "reevaluation_deadline">,
  nomination: { origin?: NominationOrigin | null }
): ScoringWindow {
  if (isNlAdded(nomination) && phase === "reevaluation") {
    return isPast(cycle.reevaluation_deadline) ? { state: "closed" } : { state: "open" };
  }
  return scoringWindow(phase, cycle);
}

/** The deadline that closes this nomination's scoring (for messages). */
export function scoringDeadlineFor(
  cycle: Pick<CycleRow, "stage1_deadline" | "reevaluation_deadline">,
  nomination: { origin?: NominationOrigin | null }
): string | null {
  return isNlAdded(nomination) ? cycle.reevaluation_deadline : cycle.stage1_deadline;
}

/**
 * Late marks locked (Director, 5 Nov): once Stage 2 is unlocked, no Stage 1
 * mark may be written. Exception for Regional Mentors on every recognition
 * (Director, 16 Nov 13:4x + 15:1x): while their window is open (sight.ts
 * mentorMarksOpen: until the leader submits the ranking, at the latest the
 * Stage 2 deadline via dutyScoringWindow) a Mentor may still give or
 * resubmit ANY mark they haven't submitted: never given, a draft, or one a
 * send-back reopened. A submitted mark stays frozen (actions/score.ts and
 * the DB trigger). Flags stay locked. A chapter National Leadership added
 * keeps its own window. NMT marks: locked, except while nmtLateOpen
 * (sight.ts nmtLateMarksOpen, Piyush 30 Nov 21:57): an NMT member may then
 * give or submit any mark they haven't submitted.
 */
export function stage2LocksMark(input: {
  stage2UnlockedAt: string | null;
  nomination: { origin?: NominationOrigin | null };
  duty: { layer: "rm" | "nmt" };
  rescoreOpen: boolean;
  /** sight.ts nmtLateMarksOpen: an NMT member's missing marks are open. */
  nmtLateOpen: boolean;
  /** true for a mark; false for a flag (recommend / approve). */
  mark: boolean;
}): boolean {
  if (!input.stage2UnlockedAt || isNlAdded(input.nomination)) return false;
  if (input.mark && input.duty.layer === "nmt" && input.nmtLateOpen) return false;
  return !(input.mark && input.duty.layer === "rm" && input.rescoreOpen);
}

/** "Regional Mentor · region SRTN", "NMT" or "NMT leader". Region codes shown as-is. */
export function dutyLayerLabel(duty: { layer: "rm" | "nmt"; region: string | null; is_nmt_leader: boolean }): string {
  if (duty.layer === "rm") return `Regional Mentor · region ${duty.region ?? ""}`;
  return duty.is_nmt_leader ? "NMT leader" : "NMT";
}

/**
 * A Regional Mentor's sheet stays open past Stage 1 while `rescoreOpen`
 * (sight.ts mentorMarksOpen: after a send-back, and in Stage 2 on every
 * recognition, Director 16 Nov 15:1x), until the cycle's Stage 2 deadline.
 * Every other duty and nomination follows nominationScoringWindow.
 */
export function dutyScoringWindow(
  phase: Phase,
  cycle: Pick<CycleRow, "stage1_deadline" | "stage2_deadline" | "reevaluation_deadline">,
  nomination: { origin?: NominationOrigin | null },
  duty: { layer: "rm" | "nmt" },
  rescoreOpen: boolean,
  /** sight.ts nmtLateMarksOpen (Piyush 30 Nov 21:57). */
  nmtLateOpen: boolean
): ScoringWindow {
  const base = nominationScoringWindow(phase, cycle, nomination);
  if (base.state === "open") return base;
  const late = (duty.layer === "rm" && rescoreOpen) || (duty.layer === "nmt" && nmtLateOpen);
  if (!late) return base;
  return isPast(cycle.stage2_deadline) ? { state: "closed" } : { state: "open" };
}
