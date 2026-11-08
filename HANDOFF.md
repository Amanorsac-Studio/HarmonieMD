# HarmonieMD handoff

_Last updated: 2026-11-08_

## Status
An earlier handoff said "no app code exists, research stage only." **That is
out of date.** This repo has a working app (about 7,800 lines in `src/`)
with desktop, mobile and CI builds.

- `npm run build`: passes. One warning: the main JS chunk is over 500 kB.
- `npm run lint`: fails with 71 problems (59 errors, 12 warnings), mostly
  empty blocks and hook rules.
- No automated tests.
- `README.md` is still the stock Vite template text.

## What the app is
From `package.json`: a *rehearsal and multi-track recording studio for
worship teams and choirs*. It's an app built on top of an audio engine,
not a general-purpose DAW.

Features in the code:
- **Song library and setlists**: `SongLibrary`, `Setlists`, `SetlistDetail`
- **Per-voice part tracks** (soprano/alto/tenor) with a mixer: `TrackRow`,
  `FaderCard`, `ChoirView`
- **Multi-track recording and editing**: `EditWindow`, `Timeline`,
  `src/audio/capture`, `src/audio/playback/ClipTools.js`
- **Click track and tempo detection**: `ClickTrack.js`, `TempoDetect.js`
- **Latency calibration**: measures the real round-trip latency with test
  tones, because browsers give no input-latency value
  (`LatencyCalibrator.js`, `SyncCalibrator.jsx`)
- **Music director mode**: `MDMode.jsx`
- **Teams, profiles, onboarding and approvals**: `TeamPage`,
  `TeamOnboarding`, `PendingApproval`, `ProfilePage`
- **Explorer and ratings**: `Explorer`, `ExplorePlayer`
- **Billing and tiers**: Stripe through Supabase edge functions in
  `supabase/functions`

## Stack (already decided)
| Layer | Choice |
|---|---|
| UI | React 19 + Vite, Zustand store (`src/store/useStore.js`) |
| Audio | Web Audio API + AudioWorklet (`src/audio/`) |
| Backend | Supabase (auth, DB, storage); SQL in `supabase/*.sql` |
| Payments | Stripe via edge functions (`supabase/BILLING-SETUP.md`) |
| Desktop | Electron (`electron/`, electron-builder) |
| Mobile | Capacitor 6 (`android/`, `ios/`) |
| CI | `.github/workflows/build.yml` builds Win/macOS/Linux/Android/iOS |

`HarmonieMD.html` is a standalone, single-file prototype from before the
React app.

## How the earlier research fits
1. **Tracktion talk ("Audio engine 2.md")**: "don't build a DAW engine
   from scratch." The project went with Web Audio instead of Tracktion/JUCE.
   That fits because the app needs rehearsal playback and simple takes, not
   pro mixing. If you ever need plugin hosting, low-latency live
   monitoring, or ASIO, revisit Tracktion Engine.
2. **Home-studio video ("How people think about audio engines.md")**:
   latency and where monitoring happens matter most. The app already
   calibrates and compensates for latency. Next step: tell users to monitor
   through their interface's direct monitoring while recording, since Web
   Audio can't give zero-latency monitoring.

## Open questions
- Who is the first audience: one church team (pilot) or a public launch?
  This decides whether billing and tiers matter yet.
- Is mobile recording a must-have? Latency on Android in a WebView is
  usually much worse than on desktop.

## Suggested next steps
1. Fix the lint errors so CI can enforce lint.
2. Replace the template `README.md` with a real one (point it to this file
   and `docs/BUILDING.md`).
3. Add a few tests around `src/audio` timing math (latency compensation,
   clip offsets). That's where regressions would hurt most.
4. Code-split the large bundle (lazy-load `EditWindow` / `Explorer`).
