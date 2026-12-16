-- ═══════════════════════════════════════════════════════════════════════
-- Yi Rural Initiatives (RI) entrepreneur tracker — /rural
-- Asked for by the national RI team (Sashank Mothi, RM RI SRTN). Director's box 17 Dec 2026:
-- inside Yi Connect, same Supabase project.
--
-- ADD-ONLY. New yi_connect.ri_* tables, one view, one sequence, one private bucket.
-- Nothing existing is changed. Chapters come from yi.chapters (read only).
-- Roles: NO new auth table. yi_directory.role_assignments with app='rural'
-- (free-text app value, no CHECK, so no role migration is needed):
--   rural_admin / rural_super_admin  national RI team, all of India
--   ri_chair / ri_co_chair / ri_member  one chapter (yi_chapter = chapter name)
-- Directory chapter chairs (app='yi', chapter_chair / chapter_co_chair) also see their chapter.
--
-- Same lock-down as ec_eoi_*: RLS on, NO policies, anon + authenticated revoked.
-- Only the server (service role) reads or writes; the server decides who sees what.
-- is_demo marks made-up people for the open demo (/rural/demo). Real use starts with:
--   delete from yi_connect.ri_entrepreneurs where is_demo;   (help + income rows cascade)
-- ═══════════════════════════════════════════════════════════════════════

create sequence if not exists yi_connect.ri_code_seq start 1;

create table if not exists yi_connect.ri_entrepreneurs (
  id uuid primary key default gen_random_uuid(),
  seq bigint not null unique default nextval('yi_connect.ri_code_seq'),
  ri_code text generated always as (
    'YI-RI-' || case when seq < 1000 then lpad(seq::text, 3, '0') else seq::text end
  ) stored,
  chapter_id uuid not null references yi.chapters(id),
  full_name text not null,
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  whatsapp text check (whatsapp is null or whatsapp ~ '^[6-9][0-9]{9}$'),
  email text,
  business_name text,
  business_type text not null,
  village text,
  district text,
  state text,
  photo_path text,
  logo_path text,
  stage text not null default 'onboarded' check (stage in ('onboarded','learning','growing','scaling')),
  start_monthly_income integer check (start_monthly_income is null or start_monthly_income >= 0),
  consent_at timestamptz not null,
  is_demo boolean not null default false,
  created_by uuid,                 -- auth.users.id of whoever signed them up
  created_at timestamptz not null default now()
);
-- One entrepreneur per phone number across India (demo people kept apart from real ones).
create unique index if not exists ri_entrepreneurs_phone_key on yi_connect.ri_entrepreneurs(phone, is_demo);
create index if not exists ri_entrepreneurs_chapter_idx on yi_connect.ri_entrepreneurs(chapter_id);

create table if not exists yi_connect.ri_help_logs (
  id uuid primary key default gen_random_uuid(),
  entrepreneur_id uuid not null references yi_connect.ri_entrepreneurs(id) on delete cascade,
  kind text not null check (kind in ('session','mentoring','training','market','finance','scaleup','other')),
  title text not null,
  note text,
  happened_on date not null,
  people_count integer check (people_count is null or people_count >= 0),
  photo_path text,
  stage_after text check (stage_after is null or stage_after in ('onboarded','learning','growing','scaling')),
  logged_by uuid,
  logged_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists ri_help_logs_ent_idx on yi_connect.ri_help_logs(entrepreneur_id, happened_on desc);

create table if not exists yi_connect.ri_income_entries (
  id uuid primary key default gen_random_uuid(),
  entrepreneur_id uuid not null references yi_connect.ri_entrepreneurs(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount integer not null check (amount >= 0),
  note text,
  logged_by uuid,
  created_at timestamptz not null default now(),
  unique (entrepreneur_id, month)
);

alter table yi_connect.ri_entrepreneurs enable row level security;
alter table yi_connect.ri_help_logs enable row level security;
alter table yi_connect.ri_income_entries enable row level security;
revoke all on yi_connect.ri_entrepreneurs, yi_connect.ri_help_logs, yi_connect.ri_income_entries from anon, authenticated;
revoke all on sequence yi_connect.ri_code_seq from anon, authenticated;

-- Totals per chapter: no names, no phone numbers, no single person's income.
create or replace view yi_connect.ri_chapter_totals with (security_invoker = true) as
select c.id as chapter_id, c.name, c.city, c.state, c.region, d.is_demo,
  count(distinct e.id) as onboarded,
  count(distinct e.id) filter (where not exists (select 1 from yi_connect.ri_help_logs h where h.entrepreneur_id = e.id)) as never_helped,
  count(distinct e.id) filter (where exists (select 1 from yi_connect.ri_help_logs h where h.entrepreneur_id = e.id and h.happened_on >= current_date - 30)) as helped_30d,
  (select count(*) from yi_connect.ri_help_logs h join yi_connect.ri_entrepreneurs e2 on e2.id = h.entrepreneur_id where e2.chapter_id = c.id and e2.is_demo = d.is_demo) as help_count,
  (select count(*) from yi_connect.ri_help_logs h join yi_connect.ri_entrepreneurs e2 on e2.id = h.entrepreneur_id where e2.chapter_id = c.id and e2.is_demo = d.is_demo and h.kind = 'session') as session_count,
  (select max(h.happened_on) from yi_connect.ri_help_logs h join yi_connect.ri_entrepreneurs e2 on e2.id = h.entrepreneur_id where e2.chapter_id = c.id and e2.is_demo = d.is_demo) as last_help_on,
  count(distinct e.id) filter (where e.stage in ('growing','scaling')) as growing_or_scaling,
  coalesce(sum(e.start_monthly_income) filter (where li.amount is not null and e.start_monthly_income is not null), 0) as income_start_sum,
  coalesce(sum(li.amount) filter (where li.amount is not null and e.start_monthly_income is not null), 0) as income_now_sum,
  count(li.amount) filter (where e.start_monthly_income is not null) as income_tracked
from yi.chapters c
cross join (values (false), (true)) as d(is_demo)
left join yi_connect.ri_entrepreneurs e on e.chapter_id = c.id and e.is_demo = d.is_demo
left join lateral (
  select i.amount from yi_connect.ri_income_entries i where i.entrepreneur_id = e.id order by i.month desc limit 1
) li on true
group by c.id, d.is_demo;
revoke all on yi_connect.ri_chapter_totals from anon, authenticated;

-- Private bucket for photos and logos (served only through short signed links).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ri-media', 'ri-media', false, 5242880, array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;
