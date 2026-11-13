-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Library delete fix + waveform peaks + Explorer redesign
-- Run this ONCE in the Supabase SQL editor:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run (idempotent).
-- ═══════════════════════════════════════════════════════════════════

-- ── 1. FIX: MDs could not delete songs from the library ───────────
-- (song_library only ever got insert/select/update policies — no delete)
drop policy if exists "team members can delete own songs" on song_library;
create policy "team members can delete own songs" on song_library
  for delete to authenticated
  using (
    exists (
      select 1 from team_members
      where team_members.team_id = song_library.team_id
      and team_members.user_id = auth.uid()
      and team_members.status = 'approved'
    )
  );

-- ── 2. Waveform preview data (Library page shows a mini waveform
--       without downloading/decoding the full audio file) ────────
alter table audio_clips add column if not exists peaks jsonb;

-- ── 3. Explorer: category + mandatory cover image ──────────────────
alter table song_library add column if not exists category text;
alter table song_library add column if not exists cover_image_url text;

-- Recreate the public catalog view to expose the new columns.
drop view if exists public_songs;
create view public_songs
with (security_invoker = off) as
select
  s.id,
  s.title,
  s.song_key,
  s.bpm,
  s.team_id,
  s.category,
  s.cover_image_url,
  t.name as team_name
from song_library s
join teams t on t.id = s.team_id
where s.is_public = true;

grant select on public_songs to authenticated;

-- ── 4. Storage bucket for cover images (public read) ───────────────
insert into storage.buckets (id, name, public)
values ('song-covers', 'song-covers', true)
on conflict (id) do nothing;

drop policy if exists "team can upload cover images" on storage.objects;
create policy "team can upload cover images" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'song-covers'
    and exists (
      select 1 from team_members
      where team_members.user_id = auth.uid()
      and team_members.status = 'approved'
      and team_members.team_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "team can update own cover images" on storage.objects;
create policy "team can update own cover images" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'song-covers'
    and exists (
      select 1 from team_members
      where team_members.user_id = auth.uid()
      and team_members.status = 'approved'
      and team_members.team_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "team can delete own cover images" on storage.objects;
create policy "team can delete own cover images" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'song-covers'
    and exists (
      select 1 from team_members
      where team_members.user_id = auth.uid()
      and team_members.status = 'approved'
      and team_members.team_id::text = (storage.foldername(name))[1]
    )
  );
