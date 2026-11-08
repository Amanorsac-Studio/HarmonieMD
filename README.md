# HarmonieMD

Church team management with a rehearsal studio built in. Leaders plan
services, schedule volunteers and run Sunday. Volunteers see when and where
they serve, reply to requests and learn the music. The Studio records parts
and turns them into practice mixes.

Native app built with [JUCE](https://juce.com) 8 (C++20). Runs on macOS,
Windows and Linux.

![Today](docs/screenshots/01-today.png)

## What's in it

**Leaders (desktop)**: Today, Plans, Calendar, Service plan (order, teams,
resources), Scheduling board with candidates and conflicts, Teams, Team
workspace, People, Person profile, Songs, Song detail with transposable
charts, Messages, Templates, Reports with CSV export, Settings, and a
full-screen service-day run view.

**Volunteers**: Home with accept/decline, My schedule, Assignment detail
(with calendar export), Availability, Rehearse with practice mixes, Inbox,
Me, and a full-screen chart reader.

**Studio**: multitrack recording with click, count-in and latency
compensation, part practice with per-part faders and section looping, and MD
mode for driving rehearsal from the stage.

Screenshots of every page are in [`docs/screenshots`](docs/screenshots).

## Build

You need CMake 3.22+ and a C++20 compiler (Xcode 15, Visual Studio 2022, or
GCC 11+). CMake downloads JUCE on first configure.

```bash
cmake -S app -B app/build -DCMAKE_BUILD_TYPE=Release
```

```bash
cmake --build app/build --config Release --parallel
```

On Linux, install the JUCE dependencies first:

```bash
sudo apt-get install -y libasound2-dev libfreetype-dev libfontconfig1-dev libx11-dev libxrandr-dev libxinerama-dev libxcursor-dev libxcomposite-dev libgl1-mesa-dev
```

To use a JUCE checkout you already have, add `-DHARMONIE_JUCE_DIR=/path/to/JUCE`.

### Run and test

```bash
app/build/HarmonieTests_artefacts/Release/HarmonieTests
```

```bash
app/build/HarmonieMD_artefacts/Release/HarmonieMD
```

Render every page to PNG (used in CI):

```bash
app/build/HarmonieMD_artefacts/Release/HarmonieMD --screenshots shots --today 2026-11-10
```

`--data <file>` opens a specific church file instead of the default one.

## Layout

| Path | What |
|---|---|
| `app/Source/Model` | Church data, dates, JSON storage, the example church |
| `app/Source/Logic` | Scheduling, readiness, planning, transposition, reports |
| `app/Source/Audio` | Audio engine, latency detection, practice-part synthesis |
| `app/Source/UI` | Theme, drawing layer, app shell, and one file per group of pages |
| `app/Tests` | Unit tests for everything in Model, Logic and Audio |
| `legacy/web-prototype` | The earlier React/Electron prototype, kept for reference |

## Data

Each computer keeps its church in one JSON file (Settings › Data shows where).
Export and import move it between computers. There is no server yet, so
volunteers on other devices don't see changes live. See `HANDOFF.md`.

## Licences

JUCE is dual-licensed (AGPLv3 or commercial). Shipping HarmonieMD as
closed-source software needs a commercial JUCE licence. Bundled fonts:
Source Sans 3 and Source Serif 4 (SIL Open Font License 1.1, see
`app/Resources/fonts`).
