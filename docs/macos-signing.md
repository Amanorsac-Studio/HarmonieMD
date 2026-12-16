# Signed, notarised macOS installer from GitHub Actions

How HarmonieMD builds its Mac installer: signed with Developer ID, notarised by Apple,
stapled, and accepted by Gatekeeper as "Notarized Developer ID". First working run:
16 Dec 2026, Apple submission `3439b11f-4b8a-4feb-8ff7-65bdecfabd07`, status Accepted.

Any Mac app built in GitHub Actions can use this (JUCE, Xcode, Electron, anything that
produces an `.app`). Change the four values marked in step 2, nothing else.

## 1. Organisation secrets (already set up for Amanorsac Studio)

The repository needs access to these organisation secrets (GitHub > organisation
Settings > Secrets and variables > Actions > each secret > Repository access):

| Secret | What it is |
|---|---|
| `MAC_CERT_P12` | base64 of the **Developer ID Application** `.p12` |
| `MAC_CERT_PASSWORD` | its password |
| `MAC_INSTALLER_P12` | base64 of the **Developer ID Installer** `.p12` |
| `MAC_INSTALLER_PASSWORD` | its password |
| `APPLE_TEAM_ID` | team id |
| `ASC_KEY_P8` | App Store Connect API key (`.p8`, raw text or base64) |
| `ASC_KEY_ID`, `ASC_ISSUER_ID` | that key's id and issuer |

The step also tries `MAS_INSTALLER_PASSWORD`, `MAS_INSTALLER_P12_PASSWORD`,
`APPLE_DIST_PASSWORD`, `APPLE_DIST_P12_PASSWORD` and `IOS_CERT_PASSWORD`, so it works
whichever of those holds the right password. Spaces or line breaks pasted into a
secret are ignored.

## 2. Files and values to change for your app

1. **Entitlements file**, e.g. `packaging/macos/<App>.entitlements`. Only what the app
   needs. For an app that records audio:

   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
   <plist version="1.0">
   <dict>
       <key>com.apple.security.device.audio-input</key>
       <true/>
   </dict>
   </plist>
   ```

2. In the steps below, replace:
   - `app/build/HarmonieMD_artefacts/Release/HarmonieMD.app` with your built `.app` path (it appears 3 times)
   - `packaging/macos/HarmonieMD.entitlements` with your entitlements file
   - `com.harmoniemd.app.pkg` with your bundle id + `.pkg`
   - `HarmonieMD-` in the output file names with your app name

3. JUCE apps: also set `HARDENED_RUNTIME_ENABLED TRUE` and
   `HARDENED_RUNTIME_OPTIONS "com.apple.security.device.audio-input"` in `juce_add_gui_app`.

## 3. The workflow steps

Paste these into a job that runs on `macos-15`, **after** the step that builds the
`.app`. Give the job `permissions: contents: write` if you also upload to a release.
The output is `dist/<App>-<version>-macOS.pkg` (the installer to ship) and
`dist/<App>-<version>-macOS.zip` (the stapled app).

```yaml
# Amanorsac macOS Signing Standard: Developer ID, hardened runtime, notarised and stapled.
# Split into steps with time limits so a hang stops fast and the log shows where.
- name: macOS - import signing certificates
  id: mac_certs
  if: runner.os == 'macOS'
  timeout-minutes: 5
  env:
    MAC_CERT_P12: ${{ secrets.MAC_CERT_P12 }}
    MAC_CERT_PASSWORD: ${{ secrets.MAC_CERT_PASSWORD }}
    MAC_INSTALLER_P12: ${{ secrets.MAC_INSTALLER_P12 }}
    MAC_INSTALLER_PASSWORD: ${{ secrets.MAC_INSTALLER_PASSWORD }}
    # Same password secrets the TestFlight / Mac App Store scripts try.
    PW_1: ${{ secrets.MAS_INSTALLER_PASSWORD }}
    PW_2: ${{ secrets.MAS_INSTALLER_P12_PASSWORD }}
    PW_3: ${{ secrets.APPLE_DIST_PASSWORD }}
    PW_4: ${{ secrets.APPLE_DIST_P12_PASSWORD }}
    PW_5: ${{ secrets.IOS_CERT_PASSWORD }}
    APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
    ASC_KEY_P8: ${{ secrets.ASC_KEY_P8 }}
  run: |
    set -euo pipefail
    if [ -z "${MAC_CERT_P12:-}" ] || [ -z "${MAC_INSTALLER_P12:-}" ] || [ -z "${ASC_KEY_P8:-}" ] || [ -z "${APPLE_TEAM_ID:-}" ]; then
      echo "::warning::Signing secrets are not available to this repo, so the macOS app is NOT signed or notarised."
      echo "signed=no" >> "$GITHUB_OUTPUT"; exit 0
    fi
    KC="$RUNNER_TEMP/signing.keychain-db"; KCPW=$(uuidgen)
    echo "::add-mask::$KCPW"
    security create-keychain -p "$KCPW" "$KC"
    security set-keychain-settings -lut 21600 "$KC"
    security unlock-keychain -p "$KCPW" "$KC"
    security list-keychains -d user -s "$KC" $(security list-keychains -d user | tr -d '"')
    echo "KC=$KC" >> "$GITHUB_ENV"

    # Decode like the TestFlight scripts: ignore spaces and line breaks in the base64.
    printf '%s' "$MAC_CERT_P12" | tr -d '[:space:]' | base64 --decode > "$RUNNER_TEMP/app.p12"
    printf '%s' "$MAC_INSTALLER_P12" | tr -d '[:space:]' | base64 --decode > "$RUNNER_TEMP/inst.p12"
    trim () { printf '%s' "$1" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'; }
    OSSL="$(brew --prefix openssl@3)/bin/openssl"
    import_p12 () {  # file, then candidate passwords
      local f="$1" pw; shift
      for pw in "$@"; do
        pw="$(trim "$pw")"
        # Never pass an empty -P: 'security' then opens a password dialog nobody can answer.
        [ -n "$pw" ] || continue
        # Check the password with OpenSSL first (never prompts), then import as a legacy p12,
        # which is what macOS 'security' can read. -A: no keychain access prompts later.
        P12PW="$pw" "$OSSL" pkcs12 -in "$f" -nodes -passin env:P12PW -out "$f.pem" 2>/dev/null || continue
        P12PW="$pw" "$OSSL" pkcs12 -export -legacy -macalg sha1 -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES \
          -in "$f.pem" -passout env:P12PW -out "$f.legacy.p12"
        rm -f "$f.pem"
        security import "$f.legacy.p12" -f pkcs12 -k "$KC" -P "$pw" -A
        echo "$(basename "$f"): imported"; return 0
      done
      echo "::error::$(basename "$f"): none of the password secrets open it"; return 1
    }
    import_p12 "$RUNNER_TEMP/app.p12" \
      "$MAC_CERT_PASSWORD" "$MAC_INSTALLER_PASSWORD" "$PW_1" "$PW_2" "$PW_3" "$PW_4" "$PW_5"
    import_p12 "$RUNNER_TEMP/inst.p12" \
      "$MAC_INSTALLER_PASSWORD" "$MAC_CERT_PASSWORD" "$PW_1" "$PW_2" "$PW_3" "$PW_4" "$PW_5"
    rm -f "$RUNNER_TEMP"/app.p12* "$RUNNER_TEMP"/inst.p12*
    security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KCPW" "$KC" >/dev/null
    security find-identity -v "$KC"
    APP_ID=$(security find-identity -v -p codesigning "$KC" | sed -n 's/.*"\(Developer ID Application: .*\)"/\1/p' | head -1)
    INST_ID=$(security find-identity -v "$KC" | sed -n 's/.*"\(Developer ID Installer: .*\)"/\1/p' | head -1)
    [ -n "$APP_ID" ] || { echo "::error::MAC_CERT_P12 holds no 'Developer ID Application' certificate"; exit 1; }
    [ -n "$INST_ID" ] || { echo "::error::MAC_INSTALLER_P12 holds no 'Developer ID Installer' certificate"; exit 1; }
    { echo "APP_ID=$APP_ID"; echo "INST_ID=$INST_ID"; } >> "$GITHUB_ENV"
    echo "signed=yes" >> "$GITHUB_OUTPUT"

- name: macOS - package unsigned (no signing secrets)
  if: runner.os == 'macOS' && steps.mac_certs.outputs.signed == 'no'
  run: |
    mkdir -p dist
    ditto -c -k --keepParent app/build/HarmonieMD_artefacts/Release/HarmonieMD.app dist/HarmonieMD-macOS-unsigned.zip

- name: macOS - sign with Developer ID (hardened runtime)
  if: runner.os == 'macOS' && steps.mac_certs.outputs.signed == 'yes'
  timeout-minutes: 10
  run: |
    set -euo pipefail
    APP=app/build/HarmonieMD_artefacts/Release/HarmonieMD.app
    find "$APP/Contents" -type f \( -name '*.dylib' -o -name '*.so' \) -print0 |
      xargs -0 -I{} codesign --force --timestamp --options runtime --sign "$APP_ID" --keychain "$KC" {}
    codesign --force --timestamp --options runtime --entitlements packaging/macos/HarmonieMD.entitlements \
      --sign "$APP_ID" --keychain "$KC" "$APP"
    # Checks from the standard: runtime flag, secure timestamp, no get-task-allow.
    codesign --verify --strict --deep --verbose=2 "$APP"
    INFO=$(codesign -dvv "$APP" 2>&1)
    echo "$INFO" | grep -q "flags=.*runtime" || { echo "::error::hardened runtime flag missing"; exit 1; }
    echo "$INFO" | grep -q "^Timestamp=" || { echo "::error::secure timestamp missing"; exit 1; }
    if codesign -d --entitlements - "$APP" 2>/dev/null | grep -q get-task-allow; then echo "::error::get-task-allow present"; exit 1; fi
    VERSION=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$APP/Contents/Info.plist")
    mkdir -p dist
    PKG="dist/HarmonieMD-${VERSION}-macOS.pkg"
    pkgbuild --component "$APP" --install-location /Applications --identifier com.harmoniemd.app.pkg \
      --version "$VERSION" "$RUNNER_TEMP/unsigned.pkg"
    productsign --sign "$INST_ID" --keychain "$KC" --timestamp "$RUNNER_TEMP/unsigned.pkg" "$PKG"
    { echo "PKG=$PKG"; echo "VERSION=$VERSION"; } >> "$GITHUB_ENV"

- name: macOS - notarise with Apple
  if: runner.os == 'macOS' && steps.mac_certs.outputs.signed == 'yes'
  timeout-minutes: 35
  env:
    APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
    ASC_KEY_P8: ${{ secrets.ASC_KEY_P8 }}
    ASC_KEY_ID: ${{ secrets.ASC_KEY_ID }}
    ASC_ISSUER_ID: ${{ secrets.ASC_ISSUER_ID }}
  run: |
    set -euo pipefail
    # The key may be stored raw or base64 (same as the TestFlight scripts).
    K="$RUNNER_TEMP/AuthKey.p8"
    printf '%s' "$ASC_KEY_P8" | base64 --decode > "$K" 2>/dev/null || true
    grep -q "BEGIN PRIVATE KEY" "$K" || printf '%s\n' "$ASC_KEY_P8" > "$K"
    AUTH=(--key "$K" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID")
    OUT=$(xcrun notarytool submit "$PKG" "${AUTH[@]}" --wait --timeout 30m --output-format json) || true
    echo "$OUT"
    ID=$(echo "$OUT" | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin).get("id",""))' 2>/dev/null || true)
    STATUS=$(echo "$OUT" | /usr/bin/python3 -c 'import json,sys; print(json.load(sys.stdin).get("status",""))' 2>/dev/null || true)
    if [ "$STATUS" != "Accepted" ]; then
      [ -n "$ID" ] && xcrun notarytool log "$ID" "${AUTH[@]}" || true
      rm -f "$K"; echo "::error::notarisation status: ${STATUS:-no answer}"; exit 1
    fi
    rm -f "$K"

- name: macOS - staple and check
  if: runner.os == 'macOS' && steps.mac_certs.outputs.signed == 'yes'
  timeout-minutes: 5
  run: |
    set -euo pipefail
    APP=app/build/HarmonieMD_artefacts/Release/HarmonieMD.app
    xcrun stapler staple "$PKG"
    xcrun stapler staple "$APP"
    spctl --assess --type install --verbose "$PKG"
    spctl --assess --type execute --verbose "$APP"
    ditto -c -k --keepParent "$APP" "dist/HarmonieMD-${VERSION}-macOS.zip"

- name: macOS - remove signing keychain
  if: always() && runner.os == 'macOS' && env.KC != ''
  run: security delete-keychain "$KC" || true

```

Then upload `dist/*` wherever you publish (HarmonieMD uses
`gh release upload preview dist/* --clobber`).

## 4. What went wrong first (so the next app doesn't repeat it)

1. **"MAC verification failed during PKCS12 import"**: macOS `security` can only read
   *legacy* `.p12` files (3DES, SHA1 MAC). Certificates exported with newer OpenSSL
   aren't legacy. The step re-packs every certificate with
   `openssl pkcs12 -export -legacy -macalg sha1 -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES`
   before importing it.
2. **Password with a stray space or line break**: passwords are trimmed, and several
   password secrets are tried.
3. **Build hung for 90 minutes**: `security import -P ""` (an empty password) opens a
   password dialog on the runner that nobody can answer. Never pass an empty password.
   The step checks each password with OpenSSL first, which never prompts, and imports
   with `-A` so codesign never asks for keychain access either.
4. **"Unknown format in import"**: `security` guesses the format from the file
   extension. Name the file `.p12` and pass `-f pkcs12`.
5. Every step has a `timeout-minutes`, and `notarytool` has `--timeout 30m`, so a hang
   stops fast. If Apple rejects the app, the step prints Apple's log.

## 5. Cost

Mac runners cost about 10x Linux minutes on a private repository. Run the Mac job only
on a manual run or a version tag, and add a `concurrency` group so a new run cancels
the old one. A full Mac build plus notarisation took about 15 minutes.

## 6. Checking a download yourself

```bash
spctl --assess --type install --verbose HarmonieMD-0.1.0-macOS.pkg
```

It should print `accepted` and `source=Notarized Developer ID`.
