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

On the live project only 007 and 008 are new.

`functions/` holds the Stripe edge functions; see `BILLING-SETUP.md`.
