$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win2 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }
}
"@
# Resolve relative to this script so the tool works wherever the repo lives.
$out = Join-Path (Split-Path $PSScriptRoot -Parent) "screenshots\raw"
New-Item -ItemType Directory -Force -Path $out | Out-Null
$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
if (-not (Test-Path $chrome)) { $chrome = "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" }
$profile = "$env:TEMP\hmd-shot-profile"

$shots = @(
  @{ name="09-explore-player"; url="http://localhost:5173/?demo=1&page=explore-song"; w=1440; h=980 },
  @{ name="10-notices";        url="http://localhost:5173/?demo=1&page=announcements"; w=1440; h=900 }
)

foreach ($s in $shots) {
  Write-Host "Capturing $($s.name)..."
  $p = Start-Process $chrome -PassThru -ArgumentList @(
    "--app=$($s.url)","--window-size=$($s.w),$($s.h)","--window-position=60,40",
    "--user-data-dir=$profile","--disable-gpu","--disable-gpu-compositing",
    "--no-first-run","--no-default-browser-check","--hide-crash-restore-bubble")
  Start-Sleep -Milliseconds 4200
  $h = $p.MainWindowHandle
  if ($h -eq 0) { $p2 = Get-Process -Id $p.Id -ErrorAction SilentlyContinue; if ($p2) { $h = $p2.MainWindowHandle } }
  if ($h -eq 0) { Write-Host "  !! no handle"; try { $p.Kill() } catch {}; continue }
  [Win2]::ShowWindow($h,5) | Out-Null; [Win2]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 1200
  $r = New-Object Win2+RECT; [Win2]::GetClientRect($h,[ref]$r) | Out-Null
  $w = $r.R-$r.L; $ht = $r.B-$r.T
  if ($w -gt 100) {
    $bmp = New-Object System.Drawing.Bitmap $w,$ht
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $g.GetHdc(); [Win2]::PrintWindow($h,$hdc,2) | Out-Null; $g.ReleaseHdc($hdc)
    $bmp.Save("$out\$($s.name).png",[System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose(); Write-Host "  saved ${w}x${ht}"
  }
  try { $p.CloseMainWindow() | Out-Null; Start-Sleep -Milliseconds 500; if(!$p.HasExited){$p.Kill()} } catch {}
  Start-Sleep -Milliseconds 500
}
