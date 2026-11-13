# HarmonieMD handoff

_Last updated: 2026-11-13_

## Direction
HarmonieMD is a **worship-team app** with two front ends on one Supabase backend:

| Part | Where | What |
|---|---|---|
| Web app | `web/` | The original React app (restored), with service order, chord charts, availability, Bass lanes, live EQ and mix export added. Electron and Capacitor wrappers for desktop/phone. |
| Desktop app | `app/` | JUCE 8 (C++20). Signs in to the same Supabase project and shows the same team, setlists, songs and takes. Records takes that upload exactly like the web app's. |
| Database | `supabase/` | Migrations 000–009, shared by both apps. |

Both use the white design: warm white `#F7F6F2`, ink `#202724`, evergreen `#204C3B`,
Source Serif 4 headings.

## Principles (from the original HarmonieMD, kept in both apps)
- SATB-native: every song has nine lanes, `song` plus soprano/alto/tenor/bass L/R.
- Roles: `md` (everything), `amd` (records vocals), `choir` (listens, RSVPs, marks practised). Join codes and MD approval.
- Nothing is thrown away: re-recording keeps the earlier take inactive (`is_active`, `take_number`).
- Local first: takes stay on the device until **Save**. The desktop keeps unsaved takes across restarts (`pending-takes.json`).
- We measure latency (test chirp) and place takes by it; a take that would start before 0:00 keeps its alignment with `clip_offset`.

## Live database status (project krqpqiazohafojnjybuz)
- Had 000–004. `supabase/apply-to-live.sql` (007 + 008) **has been run**.
- `supabase/apply-to-live-2.sql` (005 takes, 006 security, 009 guest listening) **still needs running**. Until then:
  anonymous visitors can read setlists, recording uploads fall back to no take columns, and guests can't play public songs.

## Desktop app: how it fits together
- `app/Source/Cloud/Supabase.*`: blocking client on `juce::WebInputStream` (password sign-in + refresh,
  PostgREST select/insert/update/upsert/delete, storage upload/download). libcurl on Linux.
- `app/Source/Cloud/CloudTypes.*`: rows, comping rules, the web's 1,500-point peaks. Unit tested.
- `app/Source/Cloud/CloudStore.*`: state on the message thread, network on a thread pool, session in
  `cloud-session.json`, downloaded audio in `cloud-cache/`, recorded takes in `cloud-takes/`.
- `app/Source/UI/Pages/CloudPages.cpp`: Sign in, Setlists, Setlist (details, RSVP, service order, songs, team),
  Songs, Explore, Studio (nine lanes, M/S, arm, takes menu, record, Save, chart with transpose, Mark practised).
- `AudioEngine` now has stereo tracks and equal-power pan (same angles as the web mixer).
- The older local planner pages (Plans, Scheduling, People…) are still compiled but not in the navigation.

## Testing
- `HarmonieTests`: all pass. `HMD_LIVE=1 HarmonieTests` also checks the live project as a guest.
- `HarmonieMD --screenshots <dir>` renders the worship-team pages with demo data (no login needed).
- A signed-in run against real data needs a test account; sign-in has only been checked with a wrong password.

## Next
1. Run `apply-to-live-2.sql`, then re-run `HMD_LIVE=1 HarmonieTests` (guests should see public clips; setlists 0).
2. Test sign-in, recording and Save on the desktop with an MD account; confirm the take plays on the web.
3. Editing service order and charts on desktop (web-only today).
4. Per-lane volume faders and EQ on desktop (web has them).
5. Rebuild the Windows installer / preview release from the new desktop app.
6. Licensing: closed-source distribution needs a commercial JUCE licence.
