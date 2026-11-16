-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Choir notes (rehearsal sheet per song)
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════

-- One rehearsal sheet per song, stored with the song so every team member (web and
-- desktop) reads the same thing. Shape:
--   {"lead":"","artist":"","rows":[{"sec":"Verse","times":2,"half":false,"parts":"Lead","notes":""}]}
-- Key, BPM, time signature and title stay in the song's own columns.
-- Reading follows song_library's member read policy; writing its MD-only write policy.
alter table song_library add column if not exists choir_notes jsonb;

notify pgrst, 'reload schema';
