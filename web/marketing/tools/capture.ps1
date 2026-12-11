# Captures marketing screenshots of HarmonieMD.
#
# Uses PrintWindow(PW_RENDERFULLCONTENT) rather than CopyFromScreen so the
# capture is of the WINDOW'S OWN CONTENT — screen-grabbing picks up whatever
# other app happens to be floating on top. Chrome is launched with --disable-gpu
# because GPU-composited surfaces don't reliably render into PrintWindow's DC.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win {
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

$chrome = @(
  "C:\Program Files\Google\Chrome\Application\chrome.exe",
  "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $chrome) { throw "Chrome not found" }

$shots = @(
  @{ name="01-explore-guest";  url="http://localhost:5173/?demo=1&page=explore";    w=1440; h=900 },
  @{ name="02-setlists";       url="http://localhost:5173/?demo=1&page=setlists";   w=1440; h=900 },
  @{ name="03-setlist-detail"; url="http://localhost:5173/?demo=1&page=detail";     w=1440; h=900 },
  @{ name="04-md-editor";      url="http://localhost:5173/?demo=1&page=song-md";    w=1600; h=980 },
  @{ name="05-choir-mode";     url="http://localhost:5173/?demo=1&page=song-choir"; w=1440; h=980 },
  @{ name="06-library";        url="http://localhost:5173/?demo=1&page=library";    w=1440; h=900 },
  @{ name="07-team-plans";     url="http://localhost:5173/?demo=1&page=team";       w=1440; h=900 },
  @{ name="08-profile";        url="http://localhost:5173/?demo=1&page=profile";    w=1440; h=900 }
)

$profile = "$env:TEMP\hmd-shot-profile"

foreach ($s in $shots) {
  Write-Host "Capturing $($s.name)..."
  $p = Start-Process $chrome -PassThru -ArgumentList @(
    "--app=$($s.url)",
    "--window-size=$($s.w),$($s.h)",
    "--window-position=60,40",
    "--user-data-dir=$profile",
    "--disable-gpu","--disable-gpu-compositing",
    "--no-first-run","--no-default-browser-check",
    "--disable-features=Translate,InfiniteSessionRestore",
    "--hide-crash-restore-bubble"
  )
  Start-Sleep -Milliseconds 4200

  $h = $p.MainWindowHandle
  if ($h -eq 0) { $p2 = Get-Process -Id $p.Id -ErrorAction SilentlyContinue; if ($p2) { $h = $p2.MainWindowHandle } }
  if ($h -eq 0) { Write-Host "  !! no window handle"; try { $p.Kill() } catch {}; continue }

  [Win]::ShowWindow($h, 5) | Out-Null
  [Win]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 1200

  $r = New-Object Win+RECT
  [Win]::GetClientRect($h, [ref]$r) | Out-Null
  $w = $r.R - $r.L; $ht = $r.B - $r.T

  if ($w -gt 100 -and $ht -gt 100) {
    $bmp = New-Object System.Drawing.Bitmap $w, $ht
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $g.GetHdc()
    [Win]::PrintWindow($h, $hdc, 2) | Out-Null   # 2 = PW_RENDERFULLCONTENT
    $g.ReleaseHdc($hdc)
    $bmp.Save("$out\$($s.name).png", [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Host "  saved ${w}x${ht}"
  } else { Write-Host "  !! bad rect ${w}x${ht}" }

  try { $p.CloseMainWindow() | Out-Null; Start-Sleep -Milliseconds 500; if (!$p.HasExited) { $p.Kill() } } catch {}
  Start-Sleep -Milliseconds 600
}

Get-ChildItem $out -Filter *.png | Select-Object Name, @{n='KB';e={[math]::Round($_.Length/1KB)}}
