# HarmonieMD handoff

_Last updated: 2026-11-15_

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
All migrations 000–009 are live (`apply-to-live.sql` and `apply-to-live-2.sql` were run).
Checked: guests see 0 setlists, can list public songs and download their audio; take columns exist.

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
- Windows installer (preview release) installed and signed in by the owner. Recording + Save on desktop,
  then hearing that take on the web, has not been confirmed yet.

## Next
1. Record and Save a take on desktop; confirm it plays on the web (and a web take plays on desktop).
2. macOS build: the macOS CI job is cancelled at the GitHub account level; needs enabling there.
3. Editing service order and charts on desktop (web-only today).
4. Per-lane volume faders and EQ on desktop (web has them).
5. Licensing: closed-source distribution needs a commercial JUCE licence.
