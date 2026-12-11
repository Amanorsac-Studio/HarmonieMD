#!/usr/bin/env bash
# ============================================================================
#  .github/scripts/ci_mac_appstore.sh -- the HarmonieMD desktop app (JUCE),
#  sandboxed and signed for the Mac App Store, uploaded to TestFlight.
#
#  Mac App Store pair from the studio's organization secrets:
#    APPLE_DIST_P12     Apple Distribution            (signs the .app)
#    MAS_INSTALLER_P12  3rd Party Mac Developer / Mac Installer Distribution
#                                                     (signs the .pkg)
#  The provisioning profile is fetched or made through the App Store Connect
#  API key (asc_mac_profile.py). Expects the app already built in app/build-mas.
#  Secret values are never printed.
# ============================================================================
set -euo pipefail

WORK="${GITHUB_WORKSPACE:-$(pwd)}"
TMP="${RUNNER_TEMP:-/tmp}/mas"
BUNDLE_ID="com.amanorsac.harmoniemd"
BUILT="$WORK/app/build-mas/HarmonieMD_artefacts/Release/HarmonieMD.app"
VERSION="$(sed -n 's/^project(HarmonieMD VERSION \([0-9.]*\).*/\1/p' "$WORK/app/CMakeLists.txt")"
BUILD_NUMBER="${GITHUB_RUN_NUMBER:-1}"
PKG="$WORK/dist/HarmonieMD-$VERSION-macOS-AppStore.pkg"
rm -rf "$TMP" && mkdir -p "$TMP" "$WORK/dist"
[ -d "$BUILT" ] || { echo "::error::HarmonieMD.app was not built"; exit 1; }

trim() { printf '%s' "$1" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//'; }

missing=()
for n in APPLE_TEAM_ID ASC_KEY_ID ASC_ISSUER_ID ASC_KEY_P8 APPLE_DIST_P12 MAS_INSTALLER_P12; do
  [ -n "${!n:-}" ] || missing+=("$n")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "::error::Nothing went to TestFlight. Missing organization secrets: ${missing[*]}"
  exit 1
fi
TEAM="$(trim "$APPLE_TEAM_ID")"

# ---- keychain with the Mac App Store pair -----------------------------------------
KEYCHAIN="$TMP/mas.keychain-db"
KEYCHAIN_PASSWORD="$(uuidgen)"
security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security set-keychain-settings -lut 21600 "$KEYCHAIN"
security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
security list-keychains -d user -s "$KEYCHAIN" $(security list-keychains -d user | tr -d '"')
KEY_PATH="$TMP/AuthKey.p8"
trap 'security delete-keychain "$KEYCHAIN" >/dev/null 2>&1 || true; rm -f "$TMP"/*.p12 "$KEY_PATH"' EXIT

import_p12() {   # $1 = secret name, $2 = base64 value
  printf '%s' "$2" | tr -d '[:space:]' | base64 --decode > "$TMP/in.p12" 2>/dev/null || true
  [ -s "$TMP/in.p12" ] || { echo "  $1: not valid base64"; return 1; }
  local pw
  for pw in "${PW_1:-}" "${PW_2:-}" "${PW_3:-}" "${PW_4:-}" "${PW_5:-}" "${PW_6:-}" "${PW_7:-}" ""; do
    if security import "$TMP/in.p12" -k "$KEYCHAIN" -P "$(trim "$pw")" \
         -T /usr/bin/codesign -T /usr/bin/productbuild -T /usr/bin/security >/dev/null 2>&1; then
      echo "  $1: imported"; rm -f "$TMP/in.p12"; return 0
    fi
  done
  echo "  $1: could not be opened with any of the password secrets"; rm -f "$TMP/in.p12"; return 1
}
echo "Certificates:"
import_p12 APPLE_DIST_P12    "$APPLE_DIST_P12"    || true
import_p12 MAS_INSTALLER_P12 "$MAS_INSTALLER_P12" || true
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN" >/dev/null

security find-identity -v "$KEYCHAIN" | sed 's/^/  /'
APP_ID="$(security find-identity -v -p codesigning "$KEYCHAIN" | grep -o -E '"(Apple Distribution|3rd Party Mac Developer Application)[^"]*"' | head -1 | tr -d '"' || true)"
PKG_ID="$(security find-identity -v "$KEYCHAIN" | grep -o -E '"(3rd Party Mac Developer Installer|Mac Installer Distribution)[^"]*"' | head -1 | tr -d '"' || true)"
[ -n "$APP_ID" ] || { echo "::error::No Apple Distribution identity in APPLE_DIST_P12."; exit 1; }
echo "App signed as: $APP_ID"
echo "Package signed as: ${PKG_ID:-<none yet>}"
SERIAL="$(security find-certificate -c "$APP_ID" -p "$KEYCHAIN" | openssl x509 -noout -serial | cut -d= -f2)"

# ---- App Store Connect key and provisioning profile --------------------------------
printf '%s' "$ASC_KEY_P8" | base64 --decode > "$KEY_PATH" 2>/dev/null || true
grep -q "BEGIN PRIVATE KEY" "$KEY_PATH" 2>/dev/null || printf '%s\n' "$ASC_KEY_P8" > "$KEY_PATH"
grep -q "BEGIN PRIVATE KEY" "$KEY_PATH" || { echo "::error::ASC_KEY_P8 is neither base64 nor a raw .p8 key."; exit 1; }
python3 -m venv "$TMP/venv" >/dev/null
"$TMP/venv/bin/pip" install -q pyjwt cryptography
"$TMP/venv/bin/python" "$WORK/.github/scripts/asc_mac_profile.py" "$KEY_PATH" "$(trim "$ASC_KEY_ID")" \
  "$(trim "$ASC_ISSUER_ID")" "$BUNDLE_ID" "$SERIAL" "$TMP/profile.provisionprofile"

# ---- the App Store copy of the app -------------------------------------------------
APP="$TMP/HarmonieMD.app"
ditto "$BUILT" "$APP"
PL="$APP/Contents/Info.plist"
plutil -replace CFBundleIdentifier -string "$BUNDLE_ID" "$PL"
plutil -replace CFBundleShortVersionString -string "$VERSION" "$PL"
plutil -replace CFBundleVersion -string "$BUILD_NUMBER" "$PL"
plutil -replace LSApplicationCategoryType -string "public.app-category.music" "$PL"
plutil -replace ITSAppUsesNonExemptEncryption -bool NO "$PL"
cp "$TMP/profile.provisionprofile" "$APP/Contents/embedded.provisionprofile"

cat > "$TMP/app.entitlements" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>com.apple.application-identifier</key><string>$TEAM.$BUNDLE_ID</string>
  <key>com.apple.developer.team-identifier</key><string>$TEAM</string>
  <key>com.apple.security.app-sandbox</key><true/>
  <key>com.apple.security.network.client</key><true/>
  <key>com.apple.security.device.audio-input</key><true/>
  <key>com.apple.security.files.user-selected.read-write</key><true/>
</dict></plist>
PLIST

# Nested code first (the ONNX Runtime library), then the app itself.
MAIN="$APP/Contents/MacOS/HarmonieMD"
while IFS= read -r -d '' f; do
  [ "$f" = "$MAIN" ] && continue
  if file "$f" | grep -q "Mach-O"; then
    codesign --force --sign "$APP_ID" --keychain "$KEYCHAIN" "$f"
    echo "  signed $(basename "$f")"
  fi
done < <(find "$APP/Contents" -type f -print0)
codesign --force --sign "$APP_ID" --keychain "$KEYCHAIN" --entitlements "$TMP/app.entitlements" "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"
codesign --display --entitlements - "$APP" 2>/dev/null | grep -q "app-sandbox" || { echo "::error::sandbox entitlement missing"; exit 1; }
lipo -archs "$MAIN"

# ---- installer package -----------------------------------------------------------
if [ -z "$PKG_ID" ]; then
  echo "::error::The app is built, sandboxed and signed, but MAS_INSTALLER_P12 holds no usable Mac Installer Distribution certificate, so it cannot be packaged for the App Store. Put the base64 of the .p12 (not its file name) in that organization secret and re-run."
  exit 1
fi
productbuild --component "$APP" /Applications --sign "$PKG_ID" --keychain "$KEYCHAIN" "$PKG"
pkgutil --check-signature "$PKG" | head -6
echo "Wrote $(basename "$PKG") (version $VERSION, build $BUILD_NUMBER)"

# ---- TestFlight --------------------------------------------------------------
echo "--- uploading to App Store Connect ---"
mkdir -p "$HOME/.appstoreconnect/private_keys"
cp "$KEY_PATH" "$HOME/.appstoreconnect/private_keys/AuthKey_$(trim "$ASC_KEY_ID").p8"
set +e
UPLOAD="$(xcrun altool --upload-app -f "$PKG" -t macos \
            --apiKey "$(trim "$ASC_KEY_ID")" --apiIssuer "$(trim "$ASC_ISSUER_ID")" 2>&1)"
RC=$?
set -e
rm -f "$HOME/.appstoreconnect/private_keys/AuthKey_$(trim "$ASC_KEY_ID").p8"
printf '%s\n' "$UPLOAD" | grep -vE "^\s*$" | tail -25
if [ $RC -ne 0 ] || printf '%s' "$UPLOAD" | grep -qiE "ERROR ITMS|UPLOAD FAILED|No suitable application records"; then
  if printf '%s' "$UPLOAD" | grep -qi "No suitable application records"; then
    echo "::error::The HarmonieMD app in App Store Connect has no macOS platform yet. Open the app, add the macOS platform (+ next to iOS App in the sidebar), then re-run this workflow."
  else
    echo "::error::Mac App Store upload failed (see Apple's message above)."
  fi
  exit 1
fi
echo "Uploaded Mac build $BUILD_NUMBER. It appears in TestFlight once Apple finishes processing."
