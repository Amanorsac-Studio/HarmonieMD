# Assembles a runnable Windows Electron app for HarmonieMD without electron-builder.
# Copies the prebuilt Electron runtime, packs our app source into resources\app.asar
# (so it isn't just sitting there as plain browsable files), renames + icon-stamps
# the exe, and zips a portable distributable.
$ErrorActionPreference = "Stop"

$proj      = "C:\HarmonieMD\harmoniemd"
$electron  = Join-Path $proj "node_modules\electron\dist"
$out       = Join-Path $proj "release\HarmonieMD-win"
$exeName   = "HarmonieMD.exe"

# rcedit for stamping the exe icon/metadata (regular exe, no symlink issues)
$rcedit = Get-ChildItem "$env:LOCALAPPDATA\electron-builder\Cache\winCodeSign" -Recurse -Filter "rcedit-x64.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName

Write-Host "== Cleaning previous output =="
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Path $out -Force | Out-Null

Write-Host "== Copying Electron runtime =="
robocopy $electron $out /E /NFL /NDL /NJH /NJS /NP | Out-Null

Write-Host "== Removing Electron default app =="
$defaultApp = Join-Path $out "resources\default_app.asar"
if (Test-Path $defaultApp) { Remove-Item $defaultApp -Force }

Write-Host "== Staging app source for packaging =="
$stage = Join-Path $proj "release\.asar-stage"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null
robocopy (Join-Path $proj "dist")     (Join-Path $stage "dist")     /E /NFL /NDL /NJH /NJS /NP | Out-Null
robocopy (Join-Path $proj "electron") (Join-Path $stage "electron") /E /NFL /NDL /NJH /NJS /NP | Out-Null

# Minimal package.json for the packaged app (main.cjs uses only Electron + Node core;
# the renderer bundle is fully self-contained, so no node_modules are needed at runtime).
$pkg = @{
  name        = "harmoniemd"
  productName = "HarmonieMD"
  version     = "1.0.0"
  main        = "electron/main.cjs"
} | ConvertTo-Json
Set-Content -Path (Join-Path $stage "package.json") -Value $pkg -Encoding utf8

# Pack into app.asar — not encryption, but it stops the source from being
# casually browsable in Explorer/a zip tool the way a plain folder is.
Write-Host "== Packing into app.asar =="
New-Item -ItemType Directory -Path $out -Force | Out-Null
$asarCli = Join-Path $proj "node_modules\.bin\asar.cmd"
& $asarCli pack $stage (Join-Path $out "resources\app.asar")
Remove-Item $stage -Recurse -Force

Write-Host "== Renaming electron.exe -> $exeName =="
Rename-Item (Join-Path $out "electron.exe") $exeName

if ($rcedit) {
  Write-Host "== Stamping exe icon + metadata via rcedit =="
  $exePath = Join-Path $out $exeName
  $icon    = Join-Path $proj "electron\icon.ico"
  & $rcedit $exePath --set-icon $icon `
      --set-version-string "ProductName" "HarmonieMD" `
      --set-version-string "FileDescription" "HarmonieMD" `
      --set-version-string "CompanyName" "HarmonieMD" `
      --set-file-version "1.0.0" --set-product-version "1.0.0"
} else {
  Write-Host "!! rcedit not found; exe will use default Electron icon (window/taskbar icon still applies)"
}

Write-Host "== Zipping portable distributable =="
$zip = Join-Path $proj "release\HarmonieMD-portable.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path $out -DestinationPath $zip

$size = [math]::Round((Get-ChildItem $out -Recurse | Measure-Object Length -Sum).Sum / 1MB, 1)
Write-Host "== DONE =="
Write-Host "App folder: $out ($size MB)"
Write-Host "Portable zip: $zip"
