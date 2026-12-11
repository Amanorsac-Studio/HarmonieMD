# Screenshot regeneration tools

Regenerates the captures in `../screenshots/raw/` against the live app.

## How it works

`devDemo.js` seeds the app's state store with representative content (team, members, setlists, library, Explore catalogue, and a fully populated multi-track song with synthetic waveform peaks). It also stubs the network loaders so the seeded state isn't immediately overwritten by real "signed out / empty" data.

`capture.ps1` opens each screen in its own Chrome app window and grabs it.

> **Why Chrome and not the Electron app:** the Electron build requires a real login and would show your actual (sparse) data. The dev server renders the identical UI with rich seeded content.

> **Why `PrintWindow` and not a screen grab:** screen-grabbing captures whatever is physically on top. An unrelated application window floating over the capture area silently ruins the shot. `PrintWindow(PW_RENDERFULLCONTENT)` captures the window's own content regardless of occlusion. Chrome is launched with `--disable-gpu` because GPU-composited surfaces don't reliably render into `PrintWindow`'s device context.

## Steps

1. **Restore the demo hook.** Copy `devDemo.js` into the app's `src/` folder (repo root `src/`), then add to the top of `src/main.jsx`:

   ```js
   if (import.meta.env.DEV && new URLSearchParams(location.search).get('demo') === '1') {
     const { seedDemo } = await import('./devDemo.js')
     seedDemo()
   }
   ```

2. **Start the dev server** from the repo root:

   ```bash
   npm run dev
   ```

3. **Run the capture:**

   ```bash
   powershell -ExecutionPolicy Bypass -File tools/capture.ps1
   ```

4. **⚠️ Remove the hook from `src/main.jsx` and delete `src/devDemo.js` when finished.** Demo content must never reach a production build.

## URL parameters

`http://localhost:5173/?demo=1&page=<page>`

| `page` | Screen |
|---|---|
| `explore` | Explore catalogue |
| `explore-song` | Public song player |
| `setlists` | Setlists overview |
| `detail` | Setlist detail |
| `song-md` | MD Mode multi-track editor |
| `song-choir` | Choir Mode mixer |
| `library` | Song Library |
| `team` | Team & plans |
| `profile` | Profile |
| `announcements` | Notices |

## Capturing the remaining shots manually

Six planned screenshots need UI interaction the script can't perform (opening panels, selecting clips). Capture these by hand:

| Shot | How to reach it |
|---|---|
| Calibration in progress / success | `?demo=1&page=song-md` → click the **I/O** button in the toolbar → **Calibrate** |
| Take stack inspector | `?demo=1&page=song-md` → click the **Inspector** button → click the Tenor 1 clip (it has two takes seeded) |
| Drag-and-drop upload | `?demo=1&page=song-md` → drag an audio file over a lane and screenshot mid-hover |
| Mobile Explore | `?demo=1&page=explore` in DevTools device mode at 375px |
| Empty state | `?demo=1&page=library`, then clear `db.library` from the console |

Use Windows **Win+Shift+S**, or add the shot to `capture.ps1` if it can be reached by URL alone.
