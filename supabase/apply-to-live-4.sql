-- HarmonieMD: generated harmony notes (012).
-- Lets the music director's generated harmony be shared with the team. Paste into the SQL editor and press Run:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run.

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Generated harmony notes per song
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════

-- Soprano, alto, tenor and bass lines written by the app from the melody, as notes:
-- { "version":1, "key":"G", "parts": { "soprano":[[start,dur,midi],...], "alto":[...], ... }, "chords":[[start,dur,"G"],...] }
-- Members read it with the song; only the music director can write it (song_library policies).
alter table song_library add column if not exists harmony jsonb;

notify pgrst, 'reload schema';
