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
