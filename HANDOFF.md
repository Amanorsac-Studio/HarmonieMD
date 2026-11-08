# HarmonieMD handoff

_Last updated: 2026-11-08_

## Status
HarmonieMD is now a native **JUCE 8 (C++20)** app in `app/`. It covers church
team management (planning, scheduling, people, songs, messages, reports) plus
the original rehearsal **Studio**. Every page from the design plan is built
and working.

- `HarmonieTests`: 1,840 checks pass (dates, storage, scheduling, planning,
  transposition, reports, latency detection, practice audio).
- The app builds on Linux with no warnings. CI (`.github/workflows/build.yml`)
  builds Linux, macOS and Windows, runs the tests, and renders screenshots.
  macOS and Windows have not been built locally yet; CI is the first check.
- `docs/screenshots/` has every page, rendered by the app itself
  (`--screenshots`).
- The old React/Electron prototype was moved to `legacy/web-prototype/`
  untouched.

## Decisions made
| Topic | Decision | Why |
|---|---|---|
| Framework | JUCE 8, CMake, fetched at configure time | Native app, real audio I/O, one codebase for desktop (iOS/Android possible later) |
| Audio | Plain JUCE `AudioDeviceManager` with our own mixer | Enough for playback, click, loop and recording. Tracktion Engine only if we need plugins or editing |
| Data | One JSON file per computer, auto-saved, export/import | Ships now with no server; easy to move to sync later |
| UI | Pages draw themselves via a small `Canvas` layer; invisible `HitButton`s give clicks, keyboard focus and screen-reader names | Fast to build many pages and keeps the mockup look |
| Fonts | Source Sans 3 + Source Serif 4, bundled | OFL licensed, close to the mockups |
| Practice audio | Generated from each song's chord chart until a real stem is recorded | Every song can be rehearsed on day one |
| Latency | Measured with a test chirp and cross-correlation; takes are shifted by it | Drivers misreport latency, which is why takes drift |
| Monitoring | Off by default; UI recommends the interface's direct monitor | From the home-studio research: zero latency only outside the computer |
| Example data | "Grace Church", generated around today's date | Same scenario as the mockups: open sound slot, Kids decline, pending guitar |

## How it fits together
- `app/Source/Model`: types, JSON, `Store` (save + change notifications), example church.
- `app/Source/Logic`: readiness, needs-attention, candidates (available / busy / conflict / away),
  assign/respond/replace, blocks that reopen slots, run-sheet times, templates, transposition, reports.
- `app/Source/Audio`: `AudioEngine` (tracks, click, count-in, loop, recording with latency offset,
  latency test), `LatencyDetector`, `PartSynth`.
- `app/Source/UI`: `MainComponent` shell (sidebar, search, volunteer tabs, back stack, toasts);
  pages in `UI/Pages/*.cpp`; `Studio.cpp` loads stems and takes for a song.

## Known limits (next work, in order)
1. **No sync between devices.** Volunteers only see what's on the computer they use. Next: a
   sync service (the old Supabase project in `legacy/web-prototype/supabase` is a starting
   point) with sign-in, then push notifications for requests.
2. **Notifications are records, not deliveries.** "Notify teams", reminders and the text-message
   preference write to message threads; nothing is emailed or texted yet.
3. **Mobile packaging.** The volunteer UI is sized for phones, but no iOS/Android targets exist
   yet (JUCE supports both; add them in CMake).
4. **Practice speed.** There is no slow-down. Adding time-stretch (e.g. Signalsmith Stretch, MIT)
   is the plan.
5. **MD mode cues** show on the MD's screen only; sending them to in-ears needs the sync layer.
6. **Licensing.** Closed-source distribution needs a commercial JUCE licence.

## Research that shaped this
1. Tracktion talk: don't build a DAW engine; we kept audio to what rehearsal needs.
2. Home-studio video: monitoring and latency matter most, so the app measures and compensates
   latency and points people to direct monitoring.
3. Scope: "like Planning Center Services" for planning and scheduling. Giving, registrations and
   check-in are out of scope.
