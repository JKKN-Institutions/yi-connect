-- future.set_active_edition(p_id) — the ONE safe way to change the current
-- Yi-Future edition (2026-12-09, Future 7.0 setup).
--
-- Why: the old setActiveEdition server action did two separate writes
-- (turn every edition off, then turn the target on). If the second write
-- failed, or the id was wrong, NO edition was current and every national
-- page showed "no active edition".
--
-- This function:
--   1. Refuses an id that does not exist (raises, nothing changes).
--   2. Flips is_active for every edition in ONE statement, so there is
--      never a moment with zero or two current editions.
--   3. Carries chapter-wide chairs (chapter_chair / chapter_co_chair) of the
--      previously current edition into the new one, so chapter chairs are
--      not locked out of their chapter dashboard on day one. Other core-team
--      roles are per-edition and are NOT copied.
--
-- Only the service role may call it (server actions use the service client
-- after requirePlatformAdmin()). PUBLIC/anon/authenticated EXECUTE is revoked
-- so no browser session can switch the edition.

create or replace function future.set_active_edition(p_id uuid)
returns void
language plpgsql
security definer
set search_path = future, public
as $$
declare
  v_prev uuid;
begin
  if p_id is null or not exists (select 1 from future.editions where id = p_id) then
    raise exception 'Edition % does not exist', p_id
      using errcode = 'P0002';
  end if;

  select id into v_prev
  from future.editions
  where is_active and id <> p_id
  order by updated_at desc nulls last
  limit 1;

  update future.editions
  set is_active = (id = p_id),
      updated_at = case when is_active is distinct from (id = p_id) then now() else updated_at end;

  if v_prev is not null then
    insert into future.chapter_core_team
      (edition_id, chapter_id, user_id, role, full_name, email, phone, is_active, person_id)
    select p_id, c.chapter_id, c.user_id, c.role, c.full_name, c.email, c.phone, true, c.person_id
    from future.chapter_core_team c
    where c.edition_id = v_prev
      and c.is_active
      and c.role::text in ('chapter_chair', 'chapter_co_chair')
    on conflict (edition_id, chapter_id, role) do nothing;
  end if;
end;
$$;

revoke all on function future.set_active_edition(uuid) from public;
revoke all on function future.set_active_edition(uuid) from anon;
revoke all on function future.set_active_edition(uuid) from authenticated;
grant execute on function future.set_active_edition(uuid) to service_role;
