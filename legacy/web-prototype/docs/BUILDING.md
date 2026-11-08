# Building HarmonieMD

HarmonieMD ships as an Electron desktop app, with Capacitor projects for
Android and iOS.

---

## The short version

**You cannot build every platform on one machine.** Apple requires macOS
hardware to compile for macOS, iOS and iPadOS — that's a licensing
restriction, not a tooling gap.

The workaround is CI. `.github/workflows/build.yml` builds **all five
platforms on GitHub's runners**, including macOS ones, so no Mac purchase is
required.

| Platform | Build locally on Windows? | Build in CI? |
|---|---|---|
| Windows | ✅ | ✅ |
| macOS | ❌ needs macOS | ✅ `macos-latest` runner |
| Linux | ❌ (technically possible, awkward) | ✅ `ubuntu-latest` |
| Android | ⚠️ needs JDK 21 + Android SDK | ✅ `ubuntu-latest` |
| iOS / iPadOS | ❌ needs Xcode on macOS | ✅ `macos-latest` (simulator only without a paid account) |

---

## Building with CI (recommended)

### Manual run
GitHub → **Actions** → **Build apps** → **Run workflow**.

Artifacts appear at the bottom of the run page when it finishes.

### Tagged release
```bash
npm version 1.0.1          # bumps package.json and tags
git push --follow-tags
```
Every platform builds and the artifacts are attached to a **draft** GitHub
Release for you to review before publishing.

---

## Building locally

### Prerequisites
- Node.js 20+
- Windows builds: nothing else
- Android builds: JDK 21 and the Android SDK (easiest via Android Studio)

### Windows
```bash
npm install
npm run dist:win
```
Produces in `release/`:
- `HarmonieMD Setup <version>.exe` — NSIS installer
- `HarmonieMD <version>.exe` — portable, no install

> There's also `scripts/assemble-win.ps1`, a lighter script that assembles a
> runnable app folder without going through electron-builder. Useful for fast
> iteration; `npm run dist:win` is what you ship.

### App icons
```bash
npm run icons
```
Regenerates `electron/icon.png` (1024×1024) and `electron/icon.ico` from the
brand definition in `scripts/make-icons.ps1`.

> The `.ico` is written by `scripts/png-to-ico.cjs` rather than a shell
> pipeline on purpose — PowerShell's `>` redirection re-encodes binary output
> as text and produces a corrupt file that electron-builder rejects with
> *"image has unknown format"*.

### macOS
Only on a Mac:
```bash
npm install
npm run dist:mac
```
Produces a universal `.dmg` (Intel + Apple Silicon) in `release/`.

### Android
```bash
npm install
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```
APK lands in `android/app/build/outputs/apk/debug/`.

Or open it in Android Studio:
```bash
npm run cap:android
```

### iOS / iPadOS
Only on a Mac, with Xcode and CocoaPods:
```bash
npm install
npm run build
npx cap sync ios
npm run cap:ios          # opens Xcode
```

---

## Signing

None of the current builds are signed. That is fine for testing but has real
consequences for distribution.

### Windows
Unsigned installers trigger a SmartScreen warning ("Windows protected your
PC"). Users can click *More info → Run anyway*, but it costs you trust and
conversions.

To sign, buy a code-signing certificate (an EV certificate gets you past
SmartScreen fastest) and add repository secrets:
- `CSC_LINK` — base64 of the `.pfx`
- `CSC_KEY_PASSWORD`

electron-builder picks these up automatically.

### macOS
Unsigned builds are quarantined by Gatekeeper. Users must right-click → Open
on first launch, and the app **cannot be notarised or shipped via the App
Store** without signing.

Requires an **Apple Developer Program membership ($99/year)**. Then add:
- `CSC_LINK` — base64 of the `.p12`
- `CSC_KEY_PASSWORD`
- `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` for notarisation

and remove `CSC_IDENTITY_AUTO_DISCOVERY: false` from the macOS job.

### iOS
There is no way around this: installing on a physical iPhone or iPad, or
shipping to the App Store, **requires a paid Apple Developer account**. The CI
job currently builds for the simulator only, which needs no certificate.

### Android
The CI job builds a **debug** APK, which will install on a device with
"unknown sources" enabled but cannot go to the Play Store.

For a Play release you need an upload keystore:
```bash
keytool -genkey -v -keystore harmoniemd.keystore \
  -alias harmoniemd -keyalg RSA -keysize 2048 -validity 10000
```
Add `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD` as
secrets, wire them into `android/app/build.gradle`, and switch the workflow to
`assembleRelease` / `bundleRelease`.

Google Play also requires a one-time $25 registration fee.

---

## ⚠️ Mobile builds run, but the UI is not mobile-ready

This is worth being blunt about before anyone installs the APK expecting a
finished product.

The interface was designed for a desktop window and contains **no responsive
breakpoints at all** (`src/styles/global.css` has zero `@media` queries).
Concretely:

| Screen | On a phone | On a tablet |
|---|---|---|
| Explore | Mostly fine — the grid already reflows | Good |
| Choir Mode | Cramped but usable | Good — this is the natural fit |
| Setlists / Library | Usable, some horizontal squeeze | Good |
| **MD multi-track editor** | **Unusable** — fixed 168px track headers, a wide timeline, and eight tools sized for a mouse | Workable with effort |
| Team / Profile | Fine | Fine |

Additional mobile gaps to expect:
- Drag-and-drop upload is pointer-based and has no touch equivalent
- Faders and clip trim handles are sized for a cursor, below the 44px
  touch-target minimum
- `AudioWorklet` recording works in modern iOS/Android WebViews, but latency
  behaviour is very different from desktop — **the calibration flow needs
  re-testing per device class**
- iOS restricts autoplay and requires a user gesture to start audio

**Recommendation:** treat the tablet as the first mobile target with Choir
Mode as the primary surface, and keep the multi-track editor desktop-only
until the layout work is done.

---

## Version numbering

`package.json` `version` drives every artifact name and the macOS/Windows
metadata. Bump it with `npm version <patch|minor|major>` so the git tag and
the package stay in sync.
