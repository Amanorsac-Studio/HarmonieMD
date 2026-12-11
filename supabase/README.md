# Supabase (shared by the web and desktop apps)

Project: `krqpqiazohafojnjybuz`

Run the files in `migrations/` in name order in the SQL editor
(https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new).
Every file is safe to re-run.

| File | What it does |
|---|---|
| 000_base_tables | Base tables the original created in the dashboard. No-op on the live project |
| 001–006 | The original app's migrations: profile, tiers, Explore fixes, guests & ratings, takes, security. 002 and 003 now drop the Explore view before recreating it so they can be re-run |
| 007_clip_edit_state | Saves clip gain, fades, mute and lock (the editor already wrote these; the columns were missing) |
| 008_worship_team | Service order, service date/times/call time, song charts, member availability |
| 009_guest_listen | Lets signed-out visitors play public songs (the old check could never see the song) |
| 010_choir_notes | Adds `song_library.choir_notes` (jsonb): the per-song rehearsal sheet (sections, repeats, parts, notes) |
| 012_harmony | Adds `song_library.harmony` (jsonb): generated soprano/alto/tenor/bass notes |
| 011_member_guard | Security: only the music director can change a member's role, approval or team (before this any member could make themselves MD) |

The live project had 000–004. `apply-to-live.sql` added 007 + 008; `apply-to-live-2.sql` adds 005, 006 and 009. `apply-to-live-3.sql` adds 010 (choir notes) and 011 (member guard). `apply-to-live-4.sql` adds 012 (harmony notes).

`functions/` holds the Stripe edge functions; see `BILLING-SETUP.md`.
