# Generates the app icon at every size the platforms need.
# Brand: deep navy -> indigo field with four stacked waveform bars in the
# SATB part colours (Song / Soprano / Alto / Tenor).
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$proj = Split-Path $PSScriptRoot -Parent
$out  = Join-Path $proj "electron"
New-Item -ItemType Directory -Force -Path $out | Out-Null

function New-Icon([int]$S) {
  $bmp = New-Object System.Drawing.Bitmap $S, $S
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.InterpolationMode = 'HighQualityBicubic'

  # Background: diagonal navy -> indigo
  $rect = New-Object System.Drawing.Rectangle 0,0,$S,$S
  $c1 = [System.Drawing.Color]::FromArgb(255, 22, 32, 58)    # #16203a
  $c2 = [System.Drawing.Color]::FromArgb(255, 109, 124, 255) # #6d7cff
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, $c1, $c2, 45.0
  $g.FillRectangle($bg, $rect)

  # Soft dark vignette bottom-left for depth
  $vig = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(46, 0, 0, 0))
  $g.FillEllipse($vig, -[int]($S*0.25), [int]($S*0.45), [int]($S*1.0), [int]($S*1.0))

  # Four waveform bars — Song, Soprano, Alto, Tenor
  $colors = @(
    [System.Drawing.Color]::FromArgb(255, 34, 197, 94),   # song   #22c55e
    [System.Drawing.Color]::FromArgb(255, 167, 139, 250), # sop    #a78bfa
    [System.Drawing.Color]::FromArgb(255, 45, 212, 191),  # alto   #2dd4bf
    [System.Drawing.Color]::FromArgb(255, 251, 191, 36)   # tenor  #fbbf24
  )
  # Relative heights (0-1) per bar, giving a waveform-like silhouette
  $heights = @(0.62, 0.86, 0.72, 0.46)

  $barW   = $S * 0.118
  $gap    = $S * 0.055
  $totalW = ($barW * 4) + ($gap * 3)
  $startX = ($S - $totalW) / 2.0
  $midY   = $S * 0.52
  $radius = $barW / 2.0

  for ($i = 0; $i -lt 4; $i++) {
    $h = $S * $heights[$i]
    $x = $startX + $i * ($barW + $gap)
    $y = $midY - ($h / 2.0)

    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $radius * 2
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc($x + $barW - $d, $y, $d, $d, 270, 90)
    $path.AddArc($x + $barW - $d, $y + $h - $d, $d, $d, 0, 90)
    $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()

    # Glow
    $glow = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(70, $colors[$i]))
    $g.FillPath($glow, $path)
    $glow.Dispose()

    # Bar
    $br = New-Object System.Drawing.SolidBrush $colors[$i]
    $g.FillPath($br, $path)
    $br.Dispose()
    $path.Dispose()
  }

  $g.Dispose(); $bg.Dispose(); $vig.Dispose()
  return $bmp
}

Write-Host "== Generating icons =="
$master = New-Icon 1024
$master.Save((Join-Path $out "icon.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "  icon.png 1024x1024"

# Windows .ico needs a multi-size bundle; png-to-ico handles that.
foreach ($sz in 16,24,32,48,64,128,256) {
  $b = New-Icon $sz
  $b.Save((Join-Path $out "icon-$sz.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $b.Dispose()
}
$master.Dispose()
Write-Host "  per-size PNGs for .ico"

# NOTE: do NOT pipe png-to-ico through PowerShell's `>` redirection — it
# re-encodes the stream as text and corrupts the binary, producing an .ico
# that electron-builder rejects with "unknown format". Write it from Node
# instead, where the Buffer is preserved byte-for-byte.
Push-Location $proj
try {
  & node (Join-Path $PSScriptRoot "png-to-ico.cjs")
  if ($LASTEXITCODE -ne 0) { throw "png-to-ico failed" }
} finally { Pop-Location }

# Tidy the intermediates
foreach ($sz in 16,24,32,48,64,128,256) {
  Remove-Item (Join-Path $out "icon-$sz.png") -Force -ErrorAction SilentlyContinue
}
Write-Host "== Done =="
