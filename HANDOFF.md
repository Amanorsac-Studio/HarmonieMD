# HarmonieMD handoff

_Last updated: 2026-12-11_

## Direction
HarmonieMD is a **worship-team app** with two front ends on one Supabase backend:

| Part | Where | What |
|---|---|---|
| Web app | `web/` | The original React app (restored), with service order, chord charts, availability, Bass lanes, live EQ and mix export added. Electron and Capacitor wrappers for desktop/phone. |
| Desktop app | `app/` | JUCE 8 (C++20). Signs in to the same Supabase project and shows the same team, setlists, songs and takes. Records takes that upload exactly like the web app's. |
| Database | `supabase/` | Migrations 000–014, shared by both apps. |

Both use the white design: warm white `#F7F6F2`, ink `#202724`, evergreen `#204C3B`, Inter throughout
(green sidebar on desktop). Launch steps for the owner: `docs/LAUNCH.md`.

## Principles (from the original HarmonieMD, kept in both apps)
- SATB-native: every song has nine lanes, `song` plus soprano/alto/tenor/bass L/R.
- Roles: `md` (everything), `amd` (records vocals), `choir` (listens, RSVPs, marks practised). Join codes and MD approval.
- Nothing is thrown away: re-recording keeps the earlier take inactive (`is_active`, `take_number`).
- Local first: takes stay on the device until **Save**. The desktop keeps unsaved takes across restarts (`pending-takes.json`).
- We measure latency (test chirp) and place takes by it; a take that would start before 0:00 keeps its alignment with `clip_offset`.

## Live database status (project krqpqiazohafojnjybuz)
Migrations 000–013 are live (`apply-to-live.sql` through `apply-to-live-5.sql` were run).
**Not yet run: `apply-to-live-6.sql` (014 launch security).** Run it only after the new web app is live
(its join screen calls `hmd_find_team`; the old one reads `teams`, which 014 limits to members).
On 2026-12-11 the project could not be reached at all (DNS gone): most likely paused by the free plan
after 7 days idle. Restore it in the dashboard.
`apply-to-live-5.sql` (013 positions) was run too; the `position` column answers on the live API (checked 2026-11-17).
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
- Studio has a **Split stems** button (MD/AMD only): downloads the two models once (~106 MB, to the data folder's `models/`),
  splits the Song track on a background thread, and adds Instrumental / Lead vocal / Backing vocals lanes as **local takes**
  (16-bit FLAC in `cloud-takes/`, survives restarts). **Save takes** uploads them like a recording (track keys
  `instrumental`, `lead_vocal`, `backing_vocals`) and mutes the original Song clip for everyone (`audio_clips.muted`).
- The web app knows these three keys (store, MD mode, Choir mixer, editor); the lanes only show for songs that have them.
- Verified against Easy Stems' own JavaScript on a real 61 s song: 27 dB match after aligning MP3 start padding.
  Speed on a many-core Linux box: 54 s for 61 s of audio (both models). `HarmonieSplit <file> <out> [models]` runs it from the command line.
- ONNX Runtime 1.22 is fetched by CMake per platform and shipped next to the app (installer includes `onnxruntime.dll`).
- Not done: Demucs 6-stem and HD (RoFormer) models (Hugging Face is blocked in the dev sandbox), GPU (DirectML).
- Known: JUCE's MP3 reader does not trim the encoder delay (1105 samples, ~25 ms) that browsers trim, so MP3 parts
  sit ~25 ms later on desktop than on web.
- MP3 decoding is now enabled (`JUCE_USE_MP3AUDIOFORMAT=1`); before this the desktop could not play web-uploaded MP3 parts.

## Team, scheduling, songs and choir notes (desktop, added 2026-11-16)
- Desktop nav: Setlists, Songs, Team (pending-approval badge), Notices, Explore, Audio settings.
- **Team**: join code, approve/decline, Asst. MD toggle, remove, plan member count, "Away today" tags, my availability (add/remove dates).
- **Scheduling** (on a setlist): MD adds/removes people (members marked away on the service date are flagged), adds/removes songs
  (from the library or a new one), edits details/notes, deletes the setlist. Members still confirm or decline.
- **Songs**: New song, details page (edit title/key/BPM/time, upload or replace an audio file per lane, edit the chord chart,
  add to a setlist, share on Explore, delete) and a **Split stems** button.
- **Notices**: post (normal/important) and delete; everyone reads.
- **Choir notes** (both apps): per-song rehearsal sheet in `song_library.choir_notes` (migration 010). Web: edit, copy, phone
  images, print/PDF, tap tempo (`web/src/components/ChoirNotesPanel.jsx`, `web/src/lib/choirNotes.js`). Desktop: edit + copy text
  (no phone images or PDF yet).
- **Security fix** (migration 011): before it, any member could set their own role to `md` or approve themselves, because the
  "members can update own row" policy (001) can't limit columns. Triggers now allow only the MD to change role/status/team.
- Not on the desktop yet: service order editing, song leaders (`song_assignments`), explorer ratings, profile photo, billing.
- DB to run: `supabase/apply-to-live-3.sql` (010 + 011).

## Marketing homepage and desktop feel (2026-11-17)
- **Web homepage** (`web/src/components/Landing.jsx`, `.lp-*` styles): what signed-out visitors see first, like Planning Center's
  site. Hero, features, three showcases, steps, pricing (Free 5 / Pro $29 / Team $49 members), final call to action.
  **Log in / Start free** open the app's own sign-in; **Explore songs** opens guest listening (`/#explore` goes straight there).
  Signed-in users never see it. Screenshots in `web/public/site/` are of the desktop app with demo data; the page says so, and
  tags the desktop-only features. No testimonials or usage numbers (there are none yet).
- **Desktop dialogs**: `ui::askText` / `ui::confirm` are now in-app sheets (`Common.cpp`, host set by `ui::setDialogHost`), not
  `juce::AlertWindow`. Menus restyled in `Theme.cpp`. `CloudStore::busy()` drives a loading bar in `MainComponent`.
  A page fade-in was tried and removed: `ComponentAnimator::fadeIn` left pages blank.
- `HMD_DIALOG_TEST=1` with `--screenshots` captures both dialog kinds.

## Drag-and-drop, service order editing, Cloudflare (2026-11-17)
- **Desktop**: `Canvas::grip` / `DragList` / `DragGrip` give any list drag-to-reorder (also Up/Down keys). Used for the service order,
  setlist songs and choir-notes sections. The service order is now editable on desktop (sections, items, songs from the setlist,
  edit, delete). `HMD_DRAG_TEST=1` with `--screenshots` drives a real drag and prints the order before/after.
- **Web**: `lib/useDragReorder.js` adds drag-to-reorder to the service order and setlist songs (`reorderSetlistSongs`).
- **Cloudflare Pages**: `docs/cloudflare.md`, `web/wrangler.toml`, `web/public/_redirects`, `.github/workflows/deploy-web.yml`
  (deploys from `main` when the two Cloudflare secrets exist). Not deployed: needs the owner's Cloudflare account.
- Still missing versus Planning Center: positions/roles per service (who plays what), templates, multi-service plans, item
  attachments, drag between sections on touch screens, web harmony notes playback.

## Choir view / MD view and choir notes on desktop (2026-11-16)
- Studio has two views. **Choir view** (the only view for members; MDs/AMDs switch with a button): song timeline, "You sing <part>"
  with Everything / Only my part / Without my part, a card per part (volume, mute, solo, piano guide for generated notes), and the
  song's choir notes to read. **MD view**: lanes, recording, mixer, Split stems, Harmony, note editor.
- **Choir notes** now has its own sidebar entry (list of sheets), a link from the Studio footer, and **Phone images**
  (1080x1920 PNGs, `UI/ChoirSheetImage`, same layout as the web). No PDF on desktop.
- The web choir notes panel (and every other web change on this branch) is NOT on the live site: nothing has been merged to
  `main` or deployed.

## Harmony (desktop, 2026-11-16)
Two ways to get soprano/alto/tenor/bass **notes** for a song, plus an editor. Studio > Harmony (MD/AMD).

1. **Hear the choir's real parts from the backing vocals** (needs Split stems first).
   - `Separation/Transcriber`: Spotify Basic Pitch (Apache 2.0, 230 KB, bundled as binary data `basic_pitch_nmp.onnx`) on ONNX Runtime
     gives per-frame activations for 88 notes. Windows are placed at their exact time (the reference library drifts ~0.5%).
   - `harmony::decodeChoir`: Viterbi over every close three-voice stack in the key (soprano G3..A5, alto and tenor each 3-5 semitones
     below), scored by the activations, a soft soprano-register prior, and a cost per voice that moves. Silence from the stem's level.
     Activations of the backing stem and of lead+backing are summed (the karaoke split loses some choir).
   - Measured on "Glory Glory Lord" against the real soprano/alto/tenor recordings: **66 / 60 / 62 % exactly right** on the app's own
     separated stems; **90 / 88 / 89 %** on a clean mix of the three recordings. Raw model + threshold alone was ~22%.
     The stem quality is the ceiling; a cleaner (HD/RoFormer) separation would raise it.
   - Assumes three voices in close harmony. Two-part, unison or four-part choirs are not modelled yet.
2. **Write parts around a melody**: pick the recording with the tune and which voice sings it (soprano, alto or tenor);
   the other two take the next tones of the same triad above/below (`harmonise` with `MelodyVoice`). Triad choice: the key's I, IV, V
   that contains the note. Given the real soprano this matched the real alto 73% and tenor 74% on the one test song.
3. **Note editor** (`UI/PianoRoll`): piano roll inside the Studio, one part active and the others dimmed; click to add, drag to move
   (a straight vertical drag keeps the sung timing), drag the end to resize, right-click/double-click/Delete to remove, arrows,
   Ctrl+Z, snap to a quarter-beat grid, zoom, octave up/down, clear part; clicking a note or a key plays it (`AudioEngine::audition`).
   Edits re-render the piano lanes after a pause; **Save notes** shares them (`song_library.harmony`).
- Bass = roots of chords detected from the instrumental; unverified (no real bass recording) and chord detection is weak.
- Tools: `HarmonieHarmony --choir <model> <backing> <lead|-> <key> [refS refA refT]` and the melody mode measure against real parts.
- Not done: web app showing/playing the notes; more test songs (everything is tuned on one); minor keys untested on real data;
  HD separation; lyrics under notes; exporting a MIDI file.

## Volume and EQ (desktop)
- Studio `Mixer` panel: click a lane name, then Volume plus Bass (250 Hz shelf), Mid (1 kHz bell, Q 0.9), Treble (4 kHz shelf),
  +-12 dB, same bands as the web mixer. Per-lane biquads run in `AudioEngine::renderTracks` (`Audio/Eq.h`).
  Settings are per song, per computer (`mix/<songId>.json` in the data folder); they are not shared with the team.
- Tests: filter response, and the real engine rendered offline (`renderOffline`) for volume, pan, mute and EQ.

## Testing
- `HarmonieTests`: all pass. `HMD_LIVE=1 HarmonieTests` also checks the live project as a guest.
- `HarmonieMD --screenshots <dir>` renders the worship-team pages with demo data (no login needed).
- Windows installer (preview release) installed and signed in by the owner. Recording + Save on desktop,
  then hearing that take on the web, has not been confirmed yet.

## Launch hardening (2026-12-11)
Two independent audits (web; desktop + database) before going public. Fixed:
- **014 security** (`supabase/migrations/014_launch_security.sql`): memberships can't change `team_id`/`user_id`
  (an MD of any team could move into another team as MD); only the row's own team's MD changes role/status;
  the first MD of a team must be its `created_by`; teams readable only by members/maker, joining via
  `hmd_find_team(code)`; plan/billing/join code locked to the service role; member-limit trigger locks the
  team row; `hmd_mark_practiced` RPC (singers' updates to setlist_songs silently did nothing);
  `hmd_can_write_track` (assistant MDs: voice lanes only); audio-tracks storage limited to the song's team
  (any old dashboard policy naming the bucket is dropped); covers MD-only; ratings own-rows, public songs only.
  Tested on a scratch Postgres with Supabase stubs: the takeover is refused, normal flows work.
- **Uploads on the free plan (50 MB/file)**: web `prepareAudioForUpload` (index.js) re-saves big or uncommon
  files as 16-bit WAV at a rate that fits (mono for voice lanes); desktop `Cloud/UploadPrep.*` streams to
  16-bit FLAC. Both retry dropped uploads and save the new part before deleting the old one. Web pending
  deletes persist (`hmd_cloud_delete_queue`) and are skipped for lanes whose upload failed.
- **Crashes**: desktop `Page::safely()` wraps network callbacks (26 in CloudPages); pool jobs catch exceptions;
  a take finished after the studio closes goes to `CloudStore::keepFinishedTake`; refreshed sessions are saved
  (`Client::onSessionChanged`). Web: ErrorBoundary; phones keep only the open song decoded
  (`releaseOtherSongs`); iPhone audio unlocks on every tap.
- Web: bottom nav on phones (<640 px), pointer-event loop markers, pending approval polls, sign out on Me.
- **Deep links**: the site was built with `base: './'` (for Electron), so `/join/CODE` loaded blank. Now `/`
  unless `HMD_RELATIVE_BASE=1` (the Electron scripts set it).

## Approved launch screens (2026-12-11)
Mocks: https://claude.ai/artifact/FBETqQ2SdXXCBTSG4WDEXJ (approved by the owner).
- Homepage opens on Explore (no login): search, categories, covers; tap opens the guest player. "Get
  HarmonieMD": Windows and Android from `/download` (deploy-web copies them from the `preview` release), iPhone
  via the web app, Mac coming soon. Desktop opens on Explore when signed out too.
- Choir view `PracticeControls`: any part (yours marked You), Everything / Focus / Without; section loops from
  choir-notes rows with `at` (seconds), set by the MD with "Starts here" (desktop `ChoirRow::at` keeps it).
- Invites: `InviteCard` (link, QR via `qrcode`, WhatsApp, email, share sheet, print poster); `/join/CODE`
  (`lib/joinLink.js`) carries the code through sign-up into the join form.
- DAW export: the song editor takes many files or a folder, matched by name (`lib/matchParts.js`).
- Services: `NextService` card (one-tap I can serve / I can't, your position, songs practised).
- CI: Android job builds a debug-signed APK with Capacitor.
Not built yet from the mocks: adding another team's Explore song to your library, creator pages,
the desktop invite QR (the web Team page has it).

## Interface direction (2026-11-28)
Feedback was that the UI didn't look mature. Direction, from Linear's 2026 refresh ("don't compete for attention you
haven't earned"), Planning Center's new plan view and DAW track headers:
- Sidebar stays green (the user prefers it; a neutral rail was tried and rejected 2026-11-28), grouped Plan / People / Discover.
- Controls are compact and flat: buttons draw at most 34 px (chips 30 px) with 6 px corners whatever height a page
  passes (`Canvas::button`); tool toggles are borderless until on. Nothing lifts or glows on hover (web too).
- Sentence case everywhere (badges, eyebrows, labels). One typeface, Inter, on desktop and web (the user disliked the
  Source Sans / Source Serif pair, 2026-11-28); titles are Inter Bold, slightly tighter. `theme::serif()` now returns Inter Bold.
- Lists of things are tables with column headers and dividers (Setlists: Upcoming / Past).
- Studio: 60 px toolbar (title, transport + time display, grouped tools, MD/Choir switch), colour strip and small
  console-style M/S/arm toggles in track headers, 48 px status-bar footer.
- Web: the "Calmer, more professional controls" block at the end of `web/src/styles/global.css`. The choir-notes sheet
  and the marketing page keep their own look.

## Song covers and the add-song fix (2026-11-28)
- Any song can have a cover (album art) at any time, not only when publishing to Explore. Desktop: click the cover on the
  song page (`CloudStore::setCover` / `removeCover`); web: "Add cover" on a library card (`setSongCover`). Both crop to a
  square JPEG (desktop 800 px, web 800 px) in the public `song-covers` bucket under `<team id>/`, so the desktop (which
  can't decode WebP) shows covers made on the web. Covers show in the song list, setlist songs, Explore cards and the
  song page; publishing to Explore reuses an existing cover. Desktop caches covers in `cloud-cache/covers`.
- Adding a song from the desktop failed: `song_library.bpm` is an integer and JUCE sent `72.0`
  ("invalid input syntax for type integer"). The desktop now sends a whole number; the web store rounds too (`wholeBpm`).
- Screenshots: `HMD_DEMO_COVERS=<folder with s1.jpg, s2.jpg...>` gives demo songs covers.

## Positions and copying a service (2026-11-17)
- `setlist_attendance.position` (013): one line of free text per person per service ("Keys", "Soprano", "Drums, BGV").
  Trigger `hmd_guard_attendance_update`: a member can still confirm or decline, but only the MD changes position, member or setlist.
- Desktop: on a service's Team section each person's chip shows their position; the MD clicks the chip to pick one
  (list plus "Something else..."). `CloudStore::setPosition`.
- Web: the MD types or picks the position on the roster row (`.pos-input` with a datalist); members see a chip. `setPosition` in the store.
- "Copy a service" (desktop: Service order header; web: Service Roster header) appends another service's order and adds its team
  with their positions as invited. This is how templates work for now: keep a service as the pattern and copy it. `copyService` in both stores.
  It does not copy the setlist's songs themselves; song rows in the order keep their link to the library song.

## Harmony notes on the web (2026-11-17)
`web/src/components/HarmonyPanel.jsx`, shown in the choir view and the classic MD view when `song.harmony` has notes.
A 12-second piano roll follows the playhead, with chord names, part chips (tap to hide and silence a part) and a piano-like
sound scheduled on the shared audio clock a quarter second ahead, so it follows seek, loop, speed and song pitch.
Read-only: notes are made and edited on desktop. Not shown in the multi-track editor or the guest Explore player yet.
Checked in a browser with sample notes (right number of notes scheduled, a hidden part goes silent); not yet with a real song signed in.

## Next
1. Record and Save a take on desktop; confirm it plays on the web (and a web take plays on desktop).
2. macOS build: the macOS CI job is cancelled at the GitHub account level; needs enabling there.
3. Licensing: closed-source distribution needs a commercial JUCE licence.
