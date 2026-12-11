-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD: base tables
--
-- The original project created these tables in the Supabase dashboard, so
-- they were never in the repo. This file writes them down so a fresh project
-- can be built from scratch and so the web app and the desktop app agree on
-- one schema.
--
-- On the existing project it is a no-op: every statement is
-- "create ... if not exists", and it deliberately does NOT touch row-level
-- security or policies (those live in 006_security_hardening.sql and the
-- dashboard). Run the migrations in file-name order.
-- ═══════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

create table if not exists teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  join_code   text not null unique,          -- "PREFIX-XXXX", shared by the MD
  created_at  timestamptz not null default now()
);

create table if not exists team_members (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references teams(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  initials    text,
  part        text,                          -- Soprano, Alto, Tenor, Bass, Keys, Drums, Guitar, Music Director…
  role        text not null default 'choir', -- md | amd | choir
  status      text not null default 'pending', -- pending | approved
  created_at  timestamptz not null default now()
);
create index if not exists team_members_user_idx on team_members(user_id);
create index if not exists team_members_team_idx on team_members(team_id);

create table if not exists setlists (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references teams(id) on delete cascade,
  title       text not null,
  date        text,                          -- free text in the original ("Sunday 15 Nov")
  description text,
  md_notes    text,
  status      text not null default 'draft', -- draft | published
  created_at  timestamptz not null default now()
);

create table if not exists song_library (
  id               uuid primary key default gen_random_uuid(),
  team_id          uuid not null references teams(id) on delete cascade,
  title            text not null,
  song_key         text,
  bpm              int,
  created_by_name  text,
  created_at       timestamptz not null default now()
);

create table if not exists setlist_songs (
  id               uuid primary key default gen_random_uuid(),
  setlist_id       uuid not null references setlists(id) on delete cascade,
  song_library_id  uuid not null references song_library(id) on delete cascade,
  team_id          uuid not null references teams(id) on delete cascade,
  position         int not null default 0,
  practiced_count  int not null default 0,
  created_at       timestamptz not null default now(),
  unique (setlist_id, song_library_id)
);

-- One row per recorded or uploaded clip. A track is a list of clips; takes
-- are never deleted, is_active decides which one plays (005_recording_takes).
create table if not exists audio_clips (
  id          uuid primary key default gen_random_uuid(),
  song_id     uuid not null references song_library(id) on delete cascade,
  team_id     uuid not null references teams(id) on delete cascade,
  track_key   text not null,                 -- song | soprano_l | soprano_r | alto_l | alto_r | tenor_l | tenor_r | bass_l | bass_r
  file_path   text not null,                 -- object path in the audio-tracks bucket: "{song_id}/{track_key}-{ms}.wav"
  start_time  double precision not null default 0,
  duration    double precision not null default 0,
  peaks       jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists audio_clips_song_idx on audio_clips(song_id);

create table if not exists song_assignments (
  id               uuid primary key default gen_random_uuid(),
  song_id          uuid not null references song_library(id) on delete cascade,
  member_id        uuid not null references team_members(id) on delete cascade,
  team_id          uuid not null references teams(id) on delete cascade,
  assignment_type  text not null default 'leader',  -- leader | band
  part             text,
  created_at       timestamptz not null default now(),
  unique (song_id, member_id, assignment_type)
);

create table if not exists setlist_attendance (
  id          uuid primary key default gen_random_uuid(),
  setlist_id  uuid not null references setlists(id) on delete cascade,
  member_id   uuid not null references team_members(id) on delete cascade,
  team_id     uuid not null references teams(id) on delete cascade,
  status      text not null default 'invited',  -- invited | confirmed | declined
  created_at  timestamptz not null default now(),
  unique (setlist_id, member_id)
);

create table if not exists announcements (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references teams(id) on delete cascade,
  title       text not null,
  body        text,
  priority    text not null default 'normal',   -- normal | urgent
  created_by  uuid references team_members(id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Recorded and uploaded audio. Private: read through signed URLs or the
-- authenticated client. Its policies are managed in the dashboard on the
-- existing project.
insert into storage.buckets (id, name, public)
values ('audio-tracks', 'audio-tracks', false)
on conflict (id) do nothing;

notify pgrst, 'reload schema';
