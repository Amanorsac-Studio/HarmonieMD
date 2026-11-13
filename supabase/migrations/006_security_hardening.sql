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
