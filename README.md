# HarmonieMD

A rehearsal room for worship teams. The music director plans the service and
records the parts; everyone learns their part (soprano, alto, tenor, bass) at
home, RSVPs, and marks songs practised.

Two apps share one Supabase backend, so the team, setlists, songs and takes
are the same everywhere:

- **Web** (`web/`): React app, also wrapped for desktop (Electron) and phones (Capacitor).
- **Desktop** (`app/`): native [JUCE](https://juce.com) 8 app (C++20) for macOS,
  Windows and Linux, with low-latency recording.

![Studio](docs/screenshots/06-studio.png)

## What's in it

**Setlists**: service date, times, team call time and location; service order
with run-sheet times; songs with keys; RSVPs; MD notes; publish to the team.

**Studio**: nine lanes per song (Song plus SATB left/right) with mute and solo,
click and count-in, recording on an armed lane with measured latency
compensation, every take kept (pick the one the team hears), Save to share.

**Charts**: chords over lyrics in any key. **Explore**: public songs from every team.

Screenshots are in [`docs/screenshots`](docs/screenshots). Database migrations and
setup are in [`supabase/`](supabase/README.md). Project status is in `HANDOFF.md`.

## Build

You need CMake 3.22+ and a C++20 compiler (Xcode 15, Visual Studio 2022, or
GCC 11+). CMake downloads JUCE on first configure.

```bash
cmake -S app -B app/build -DCMAKE_BUILD_TYPE=Release
```

```bash
cmake --build app/build --config Release --parallel
```

On Linux, install the JUCE dependencies first (libcurl is for talking to Supabase):

```bash
sudo apt-get install -y libcurl4-openssl-dev libasound2-dev libfreetype-dev libfontconfig1-dev libx11-dev libxrandr-dev libxinerama-dev libxcursor-dev libxcomposite-dev libgl1-mesa-dev
```

To use a JUCE checkout you already have, add `-DHARMONIE_JUCE_DIR=/path/to/JUCE`.

### Run and test

```bash
app/build/HarmonieTests_artefacts/Release/HarmonieTests
```

```bash
app/build/HarmonieMD_artefacts/Release/HarmonieMD
```

Render the pages to PNG with demo data (used in CI):

```bash
app/build/HarmonieMD_artefacts/Release/HarmonieMD --screenshots shots
```

Check the live project as a guest as well as the unit tests:

```bash
HMD_LIVE=1 app/build/HarmonieTests_artefacts/Release/HarmonieTests
```

The web app: `cd web && npm ci && npm run dev`.

## Layout

| Path | What |
|---|---|
| `web/` | The web app (React, Vite, Zustand, Supabase JS, Web Audio) |
| `app/Source/Cloud` | Desktop Supabase client, cloud data model and store |
| `app/Source/Audio` | Audio engine (stereo, pan, click, recording), latency detection |
| `app/Source/UI` | Theme, drawing layer, app shell; `Pages/CloudPages.cpp` is the worship-team app |
| `app/Source/Model`, `Logic` | Dates, transposition, and the older local planner |
| `app/Tests` | Unit tests (plus live checks with `HMD_LIVE=1`) |
| `supabase/` | Migrations shared by both apps, Stripe edge functions |

## Data

Everything lives in the Supabase project. The desktop app keeps a sign-in
session, a cache of downloaded audio, and unsaved takes in its data folder, so
recordings are never lost before you press Save.

## Licences

JUCE is dual-licensed (AGPLv3 or commercial). Shipping HarmonieMD as
closed-source software needs a commercial JUCE licence. Bundled fonts:
Source Sans 3 and Source Serif 4 (SIL Open Font License 1.1, see
`app/Resources/fonts`).
