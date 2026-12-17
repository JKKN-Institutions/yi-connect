// Shared constants for the chapter admin's "move one learner" tools
// (app/yi-future/actions/move-learner.ts).
//
// Lives in lib/ because a "use server" file may export ONLY async functions —
// a constant exported from one breaks the Vercel build.
//
// Director's decision, 17 Dec 2026: teams stay locked for learners, but a
// chapter admin can (1) move ONE learner from a locked team to another team in
// the same chapter and edition, and (2) move ONE learner who picked the wrong
// chapter to the right one, even when their team is locked. Before this the
// only fix was moving a whole college or a whole team (#907).

/** Longest reason stored. Refused above this rather than silently cut. */
export const MOVE_REASON_MAX = 500;

/**
 * Shown when the chapter move cannot write its record. The live
 * future.chapter_transfer_log only accepts 'college' and 'team' rows until
 * supabase/migrations/20261216193956_yifuture_chapter_transfer_log_delegate.sql is applied,
 * and a move that cannot be recorded must not happen.
 */
export const CHAPTER_MOVE_LOG_UNAVAILABLE =
  "Nothing was moved. Moving one learner to another chapter is switched off until a Yi-Future admin applies the pending database change (yifuture_chapter_transfer_log_delegate), because every move has to be recorded before it happens.";
