-- ═══════════════════════════════════════════════════════════════════════
-- Yi Chapter Health Card 2026, the short smart form — /health-card
-- Director's boxes 19 Dec 2026: every Yi chapter in India files here, a card counts
-- as soon as it is filed, the Chapter Chair may correct or remove one later (soft
-- remove only), and the data is kept ready to send to CII's Salesforce later.
--
-- ADD-ONLY. One new table. Nothing existing is changed or dropped.
--
-- Why not yi_connect.health_card_entries (0 rows)? It cannot hold National's card
-- without changing it: vertical_id is a NOT NULL link to yi_connect.verticals (15 rows,
-- all Erode's, no SIG / Membership Engagement / RI Acquisitions), the yi_region enum
-- has no North Eastern region and no Telangana/Karnataka/Kerala/AP region,
-- activity_name is NOT NULL but National has no such field, and its insert policy
-- admits only members of that chapter. That table and /pathfinder/health-card stay as they are.
--
-- answers holds the card exactly as National's Microsoft Form would:
--   { "<National question id>": "<answer, National's exact wording>" }
-- for every question on the person's path, with National's "NA" / "0" filler added
-- at filing time (lib/health-card-national/smart-form.ts toNationalAnswers).
--
-- Same lock-down as ri_* and ec_eoi_*: RLS on, NO policies, anon + authenticated
-- revoked. Only the server (service role) reads or writes; it decides who may.
-- ═══════════════════════════════════════════════════════════════════════

create table if not exists yi_connect.national_health_cards (
  id uuid primary key default gen_random_uuid(),
  -- Made on the phone when the card is first saved; a card sent again after a lost
  -- signal finds the same row instead of making a second one.
  client_id uuid not null unique,
  form_id text not null,               -- National's Microsoft Form id
  form_version text not null,          -- '2026-01'

  -- Who filed it (National questions 1, 2/3, 4)
  filed_by uuid not null,              -- auth.users.id
  filer_name text not null,
  filer_role text not null,
  filer_email text not null,

  -- Which chapter, when, what (National questions 5, 6, 7/8, 10)
  chapter_label text not null,         -- National's exact chapter wording
  chapter_id uuid references yi.chapters(id), -- null for Howrah / Srinagar (not in yi.chapters yet)
  region_label text not null,
  activity_date date not null,
  vertical text not null,              -- National's exact vertical wording

  answers jsonb not null,

  filed_at timestamptz not null default now(),          -- counts from here (48-hour measure)
  client_saved_at timestamptz,                          -- when the phone saved it (offline cards)
  sent_late_offline boolean not null default false,     -- reached us from the phone's offline queue

  -- "Please explain" checks (Director, 19 Dec 2026): warnings only, never blocking.
  -- Not part of National's form; kept beside it.
  checks_fired text[] not null default '{}',            -- of: big_number, repeat, wrong_box
  check_notes jsonb not null default '{}',              -- check id -> the filer's explanation
  count_method text check (count_method in ('headcount', 'registrations', 'reach', 'mou', 'estimate')),
  reach_count integer check (reach_count >= 0),         -- views / listeners / readers / billboard
  mou_strength integer check (mou_strength >= 0),       -- partner institution's total strength
  readers text check (readers in ('new', 'same')),      -- recurring media: new or same readers
  description_norm text,                                -- for "same chapter + date + description"
  post_links text[] not null default '{}',              -- specific post / photo links (no folders)

  -- Chapter Chair / Co-Chair corrections (never a hard delete). Each correct, remove and
  -- put back says who and why (Director, 19 Dec 2026): the latest in the columns below,
  -- every one of them, in order, in change_log.
  corrected_at timestamptz,
  corrected_by uuid,
  corrected_reason text,
  correction_count integer not null default 0,
  is_removed boolean not null default false,
  removed_at timestamptz,
  removed_by uuid,
  removed_reason text,
  -- [{ "at", "action": corrected | removed | put_back, "by": auth.users.id, "by_email", "reason" }]
  change_log jsonb not null default '[]',

  -- Later: CII Salesforce. Nothing sends yet.
  salesforce_sync_status text not null default 'pending'
    check (salesforce_sync_status in ('pending', 'synced', 'failed', 'skipped')),
  salesforce_id text,
  salesforce_synced_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  check (jsonb_typeof(answers) = 'object'),
  check (jsonb_typeof(check_notes) = 'object'),
  check (jsonb_typeof(change_log) = 'array'),
  check (not is_removed or removed_at is not null)
);

-- Duplicate warning: same chapter + same date + same vertical.
create index if not exists national_health_cards_dup_idx
  on yi_connect.national_health_cards (chapter_label, activity_date, vertical)
  where not is_removed;
create index if not exists national_health_cards_links_idx
  on yi_connect.national_health_cards using gin (post_links);
create index if not exists national_health_cards_chapter_idx
  on yi_connect.national_health_cards (chapter_label, filed_at desc);
create index if not exists national_health_cards_filer_idx
  on yi_connect.national_health_cards (filed_by, filed_at desc);
create index if not exists national_health_cards_sf_pending_idx
  on yi_connect.national_health_cards (salesforce_sync_status)
  where salesforce_sync_status <> 'synced';

alter table yi_connect.national_health_cards enable row level security;
revoke all on yi_connect.national_health_cards from anon, authenticated;

comment on table yi_connect.national_health_cards is
  'Yi Chapter Health Card 2026 (National''s form, short smart version at /health-card). Server-only: RLS on, no policies.';
comment on column yi_connect.national_health_cards.answers is
  'National question id -> answer in National''s exact wording, filler included. See lib/health-card-national.';
