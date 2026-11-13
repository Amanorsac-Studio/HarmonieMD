-- HarmonieMD: recording takes (005), security hardening (006), guest listening (009).
-- Your live project is missing these. Paste into the SQL editor and press Run:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run. Includes everything in fix-setlists-access.sql.

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Recording takes / comping
-- Run this ONCE in the Supabase SQL editor:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run (idempotent).
-- ═══════════════════════════════════════════════════════════════════

-- Re-recording a section no longer destroys the previous attempt. Every take
-- is kept; is_active decides which one is heard.
alter table audio_clips add column if not exists take_number int not null default 1;
alter table audio_clips add column if not exists is_active boolean not null default true;

-- Trimmed head offset (seconds into the buffer where playback starts). Needed
-- so a take recorded near 0:00 — where latency compensation would push its
-- start before the beginning of the song — keeps its true alignment instead of
-- being slid later.
alter table audio_clips add column if not exists clip_offset double precision not null default 0;

notify pgrst, 'reload schema';

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Security hardening pass
-- Run this ONCE in the Supabase SQL editor:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run (idempotent — drops and rebuilds the listed policies).
-- ═══════════════════════════════════════════════════════════════════

-- ── 1. CRITICAL: setlists was readable AND writable by anyone, no login
--       required (confirmed live — an anonymous request edited a real
--       setlist's title during this audit and was immediately reverted).
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='setlists' loop
    execute format('drop policy %I on public.setlists', pol.policyname);
  end loop;
end $$;
alter table setlists enable row level security;

create policy "team members can read setlists" on setlists
  for select to authenticated
  using (exists (
    select 1 from team_members
    where team_members.team_id = setlists.team_id
    and team_members.user_id = auth.uid()
    and team_members.status = 'approved'
  ));

create policy "MDs manage setlists" on setlists
  for all to authenticated
  using (exists (
    select 1 from team_members
    where team_members.team_id = setlists.team_id
    and team_members.user_id = auth.uid()
    and team_members.role = 'md'
    and team_members.status = 'approved'
  ))
  with check (exists (
    select 1 from team_members
    where team_members.team_id = setlists.team_id
    and team_members.user_id = auth.uid()
    and team_members.role = 'md'
    and team_members.status = 'approved'
  ));

-- ── 2. Privilege escalation: song_library / setlist_songs / audio_clips
--       write access only checked "approved team member", not role — so
--       any signed-in choir member could call the API directly (bypassing
--       the UI, which only shows these controls to the MD) to delete
--       songs, rewrite setlists, or upload/replace audio for the whole
--       team. Reading stays open to every approved member (needed for
--       normal playback); writing is now MD-only (AMD too for audio,
--       matching what the app's UI already lets an Assistant MD do).

-- song_library
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='song_library' loop
    execute format('drop policy %I on public.song_library', pol.policyname);
  end loop;
end $$;
alter table song_library enable row level security;

create policy "team members can read songs" on song_library
  for select to authenticated
  using (exists (
    select 1 from team_members
    where team_members.team_id = song_library.team_id
    and team_members.user_id = auth.uid()
    and team_members.status = 'approved'
  ));

create policy "MDs manage songs" on song_library
  for all to authenticated
  using (exists (
    select 1 from team_members
    where team_members.team_id = song_library.team_id
    and team_members.user_id = auth.uid()
    and team_members.role = 'md'
    and team_members.status = 'approved'
  ))
  with check (exists (
    select 1 from team_members
    where team_members.team_id = song_library.team_id
    and team_members.user_id = auth.uid()
    and team_members.role = 'md'
    and team_members.status = 'approved'
  ));

-- setlist_songs
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='setlist_songs' loop
    execute format('drop policy %I on public.setlist_songs', pol.policyname);
  end loop;
end $$;
alter table setlist_songs enable row level security;

create policy "team members can read setlist songs" on setlist_songs
  for select to authenticated
  using (exists (
    select 1 from setlists
    join team_members on team_members.team_id = setlists.team_id
    where setlists.id = setlist_songs.setlist_id
    and team_members.user_id = auth.uid()
    and team_members.status = 'approved'
  ));

create policy "MDs manage setlist songs" on setlist_songs
  for all to authenticated
  using (exists (
    select 1 from setlists
    join team_members on team_members.team_id = setlists.team_id
    where setlists.id = setlist_songs.setlist_id
    and team_members.user_id = auth.uid()
    and team_members.role = 'md'
    and team_members.status = 'approved'
  ))
  with check (exists (
    select 1 from setlists
    join team_members on team_members.team_id = setlists.team_id
    where setlists.id = setlist_songs.setlist_id
    and team_members.user_id = auth.uid()
    and team_members.role = 'md'
    and team_members.status = 'approved'
  ));

-- audio_clips: read stays open to any approved member (playback), but
-- keep the separate "read clips of public songs" policy for Explorer/guests.
-- Write (upload/replace/delete a track) is MD or Assistant MD only.
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='audio_clips'
    and policyname not in ('read clips of public songs') loop
    execute format('drop policy %I on public.audio_clips', pol.policyname);
  end loop;
end $$;
alter table audio_clips enable row level security;

create policy "team members can read own song clips" on audio_clips
  for select to authenticated
  using (exists (
    select 1 from song_library s
    join team_members tm on tm.team_id = s.team_id
    where s.id = audio_clips.song_id
    and tm.user_id = auth.uid()
    and tm.status = 'approved'
  ));

create policy "MDs and Asst MDs manage song clips" on audio_clips
  for all to authenticated
  using (exists (
    select 1 from song_library s
    join team_members tm on tm.team_id = s.team_id
    where s.id = audio_clips.song_id
    and tm.user_id = auth.uid()
    and tm.role in ('md', 'amd')
    and tm.status = 'approved'
  ))
  with check (exists (
    select 1 from song_library s
    join team_members tm on tm.team_id = s.team_id
    where s.id = audio_clips.song_id
    and tm.user_id = auth.uid()
    and tm.role in ('md', 'amd')
    and tm.status = 'approved'
  ));

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Guests can listen to public songs
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════

-- "read clips of public songs" (004) looks up song_library, but a signed-out
-- visitor can't see song_library rows (006 limits them to the team), so the
-- lookup always came back empty and guests heard nothing. Ask a function that
-- is allowed to look instead. It only answers yes/no for one song.
create or replace function public.hmd_song_is_public(song text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from song_library s where s.id::text = song and s.is_public = true)
$$;
grant execute on function public.hmd_song_is_public(text) to anon, authenticated;

drop policy if exists "read clips of public songs" on audio_clips;
create policy "read clips of public songs" on audio_clips
  for select to authenticated, anon
  using (public.hmd_song_is_public(audio_clips.song_id::text));

-- The audio files themselves: anyone may download the files of a public song.
-- Files are stored as {song_id}/{track}-{time}.wav.
drop policy if exists "anyone can read public song audio" on storage.objects;
create policy "anyone can read public song audio" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'audio-tracks' and public.hmd_song_is_public((storage.foldername(name))[1]));

notify pgrst, 'reload schema';
