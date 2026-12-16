-- Yi-Future: let future.chapter_transfer_log record ONE learner moved between
-- chapters (entity_type = 'delegate').
--
-- Why: Director's decision 17 Dec 2026 — a chapter admin may move a single
-- learner who picked the wrong chapter (audit rows 45, 47, 56). Until now the
-- log only accepted whole colleges and whole teams (#907). The move action
-- (app/yi-future/actions/move-learner.ts → moveLearnerToChapter) writes the log
-- row FIRST and refuses if it cannot, so the chapter move stays switched off
-- until this file is applied.
--
-- Add-only in effect: widens one CHECK; no existing row is changed or deleted.
-- NOT APPLIED by the PR that adds it.

begin;

alter table future.chapter_transfer_log
  drop constraint if exists chapter_transfer_log_entity_type_check;

alter table future.chapter_transfer_log
  add constraint chapter_transfer_log_entity_type_check
  check (entity_type in ('college', 'team', 'delegate'));

comment on column future.chapter_transfer_log.entity_type is
  'college = a college and its delegates in the source chapter; team = a team and all its members; delegate = one learner (taken off their team if they were on one).';

commit;
