-- HarmonieMD: everything the live project is missing (007 + 008). Paste all of this into
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new and press Run. Safe to re-run.

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD: keep clip edits
--
-- The editor already writes gain and fades to audio_clips (ClipTools.js), but
-- the columns never existed, so those writes failed silently and every edit
-- was lost on reload. Mute and lock were session-only. This adds all five so
-- an edit made on one device (web or desktop) shows up on the others.
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════

alter table audio_clips add column if not exists gain     double precision not null default 1;
alter table audio_clips add column if not exists fade_in  double precision not null default 0;
alter table audio_clips add column if not exists fade_out double precision not null default 0;
alter table audio_clips add column if not exists muted    boolean not null default false;
alter table audio_clips add column if not exists locked   boolean not null default false;

notify pgrst, 'reload schema';

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD: worship-team planning
--
-- Adds what a worship team needs around the setlist, without changing
-- anything the existing apps already read:
--   • setlists get a real date, service times, call time and location
--   • setlist_items: the service order (welcome, songs, message…) with timing
--   • song_library gets a chord chart, time signature, sequence and notes
--   • member_availability: dates a member can't serve
-- Same permission model as 006: approved members read, the MD writes;
-- members manage their own availability.
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════

-- Helpers so policies stay short and identical everywhere.
create or replace function public.hmd_is_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members
                 where team_id = t and user_id = auth.uid() and status = 'approved');
$$;

create or replace function public.hmd_is_md(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members
                 where team_id = t and user_id = auth.uid() and status = 'approved' and role = 'md');
$$;

-- ── Setlist details ─────────────────────────────────────────────────
alter table setlists add column if not exists service_date  date;
alter table setlists add column if not exists service_times text[] not null default '{}';  -- {"9:00","11:00"}
alter table setlists add column if not exists call_time     text;                         -- "7:30"
alter table setlists add column if not exists rehearsal_at  timestamptz;
alter table setlists add column if not exists location      text;

-- ── Service order ───────────────────────────────────────────────────
create table if not exists setlist_items (
  id               uuid primary key default gen_random_uuid(),
  setlist_id       uuid not null references setlists(id) on delete cascade,
  team_id          uuid not null references teams(id) on delete cascade,
  position         int not null default 0,
  kind             text not null default 'item',  -- header | song | item
  title            text not null,
  who              text,
  length_sec       int not null default 0,
  song_library_id  uuid references song_library(id) on delete set null,
  song_key         text,
  notes            text,
  cues             text[] not null default '{}',  -- "LIGHTS: wash on chorus"
  created_at       timestamptz not null default now()
);
create index if not exists setlist_items_setlist_idx on setlist_items(setlist_id, position);

alter table setlist_items enable row level security;
drop policy if exists "team members read service order" on setlist_items;
create policy "team members read service order" on setlist_items
  for select to authenticated using (hmd_is_member(team_id));
drop policy if exists "MDs manage service order" on setlist_items;
create policy "MDs manage service order" on setlist_items
  for all to authenticated using (hmd_is_md(team_id)) with check (hmd_is_md(team_id));

-- ── Song charts ─────────────────────────────────────────────────────
alter table song_library add column if not exists chart             text;   -- "# Verse 1" sections, [G] chords before words
alter table song_library add column if not exists time_sig          text not null default '4/4';
alter table song_library add column if not exists sequence          text;   -- "V1 C V2 C B C"
alter table song_library add column if not exists arrangement_notes text;

-- ── Availability ────────────────────────────────────────────────────
create table if not exists member_availability (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references teams(id) on delete cascade,
  member_id   uuid not null references team_members(id) on delete cascade,
  from_date   date not null,
  to_date     date not null,
  note        text,
  created_at  timestamptz not null default now(),
  check (to_date >= from_date)
);
create index if not exists member_availability_member_idx on member_availability(member_id);

alter table member_availability enable row level security;
drop policy if exists "team members read availability" on member_availability;
create policy "team members read availability" on member_availability
  for select to authenticated using (hmd_is_member(team_id));
drop policy if exists "members manage own availability" on member_availability;
create policy "members manage own availability" on member_availability
  for all to authenticated
  using (exists (select 1 from team_members m where m.id = member_id and m.user_id = auth.uid()))
  with check (exists (select 1 from team_members m where m.id = member_id and m.user_id = auth.uid() and m.team_id = member_availability.team_id));
drop policy if exists "MDs manage team availability" on member_availability;
create policy "MDs manage team availability" on member_availability
  for all to authenticated using (hmd_is_md(team_id)) with check (hmd_is_md(team_id));

notify pgrst, 'reload schema';
