-- Event call list: "This year" talking points per invitee.
-- ADD-ONLY: one new table. No existing table or column is changed.
--
-- A desk compiles 2-4 lines per invited member from chapter records (what
-- they took part in, organized or contributed this year) and loads them here.
-- The call list shows the lines on the caller's card so the call can refer
-- to them. The app only reads this table; it never writes to it.
--
-- RLS is on with NO policies and no grant to anon / authenticated: the only
-- reader is the server's service-role client in lib/data/event-call-list.ts,
-- which checks call-list access before returning any row (same path that
-- already returns invitee phone numbers).
--
-- Undo:  drop table if exists yi_connect.event_call_talking_points;

create table if not exists yi_connect.event_call_talking_points (
  event_id uuid not null references yi_connect.events(id) on delete cascade,
  member_id uuid not null,
  points text not null,
  sources text,
  prepared_at timestamptz not null default now(),
  primary key (event_id, member_id)
);

alter table yi_connect.event_call_talking_points enable row level security;

grant all on yi_connect.event_call_talking_points to service_role;

comment on table yi_connect.event_call_talking_points is 'Per-invitee talking points shown on the event call list ("This year"); loaded outside the app, read only by the server';
comment on column yi_connect.event_call_talking_points.points is '2-4 short lines, newline separated, shown as written';
comment on column yi_connect.event_call_talking_points.sources is 'Where the lines came from (for the desk that prepared them); not shown in the app';

notify pgrst, 'reload schema';
