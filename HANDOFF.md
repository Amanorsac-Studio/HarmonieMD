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

## Stem separation (ported from Easy Stems, `amanorsac/stemseperator`)
- `app/Source/Separation`: `Fft` (non-power-of-two sizes), `Mdx` (MDX-Net on ONNX Runtime, same STFT/overlap-add as
  Easy Stems' `mdx.cjs`), `Splitter` (Quick model -> instrumental; Karaoke model on the vocals -> backing; lead = vocals - backing).
- Studio has a **Split stems** button: downloads the two models once (~106 MB, to the data folder's `models/`),
  splits the Song track on a background thread, adds Instrumental / Lead vocal / Backing vocals lanes, mutes the
  original Song lane, and caches the result in `cloud-cache/stems/<clip id>/` so reopening is instant.
- Verified against Easy Stems' own JavaScript on a real 61 s song: 27 dB match after aligning MP3 start padding.
  Speed on a many-core Linux box: 54 s for 61 s of audio (both models). `HarmonieSplit <file> <out> [models]` runs it from the command line.
- ONNX Runtime 1.22 is fetched by CMake per platform and shipped next to the app (installer includes `onnxruntime.dll`).
- Not done: Demucs 6-stem and HD (RoFormer) models (Hugging Face is blocked in the dev sandbox), GPU (DirectML),
  uploading split stems so the web app plays them (web `TRACK_KEYS` is fixed at nine lanes; needs web work).
- Known: JUCE's MP3 reader does not trim the encoder delay (1105 samples, ~25 ms) that browsers trim, so MP3 parts
  sit ~25 ms later on desktop than on web.
- MP3 decoding is now enabled (`JUCE_USE_MP3AUDIOFORMAT=1`); before this the desktop could not play web-uploaded MP3 parts.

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
