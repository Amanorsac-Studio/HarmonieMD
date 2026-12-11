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
