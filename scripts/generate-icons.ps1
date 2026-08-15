# Regenerate the app/tray icons from favicon.svg (a single black path) using
# GDI+. No browser or third-party rasterizer required.
#
# Outputs:
#   build/icon.png     512x512 black (electron-builder source / Linux icon)
#   build/icon.ico     multi-size black (16/24/32/48/64/128/256) for Windows
#   build/tray-32.png  32x32 accent-blue tray icon (reference copy)
#   build/window-icon.png  256x256 accent-blue window icon (title bar / taskbar)
#   stdout             base64 of tray + window PNGs (embed into src/main/index.ts)
#
# The tray icon is tinted to the app accent blue (#7199F2) instead of black so it
# stays visible on a dark Windows taskbar.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing.Common

$root = Split-Path -Parent $PSScriptRoot
$svgPath = Join-Path $root 'favicon.svg'
$buildDir = Join-Path $root 'build'
$tmpDir = Join-Path $root '.tmp-icons\png'
New-Item -ItemType Directory -Force -Path $buildDir | Out-Null
New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null

$svg = Get-Content -LiteralPath $svgPath -Raw
$m = [regex]::Match($svg, '<path\b[^>]*\bd="([^"]*)"')
if (-not $m.Success) { throw 'No <path d="..."> found in SVG' }
$d = $m.Groups[1].Value

$tokens = [regex]::Matches($d, '([MmLlCcSsQqTtAaHhVvZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)')
$cmds = New-Object System.Collections.Generic.List[object]
$current = $null
foreach ($t in $tokens) {
  if ($t.Groups[1].Success) {
    if ($null -ne $current) { $cmds.Add($current) }
    $current = [pscustomobject]@{ cmd = $t.Groups[1].Value; args = New-Object System.Collections.Generic.List[double] }
  } else {
    $current.args.Add([double]$t.Groups[2].Value)
  }
}
if ($null -ne $current) { $cmds.Add($current) }

function New-IconPath {
  $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
  $gp.FillMode = [System.Drawing.Drawing2D.FillMode]::Alternate   # SVG fill-rule: evenodd
  $cx = 0.0; $cy = 0.0
  $first = $true
  foreach ($c in $cmds) {
    $a = $c.args
    switch -CaseSensitive ($c.cmd) {
      'M' { if (-not $first) { $gp.StartFigure() }; $first = $false; $cx = $a[0]; $cy = $a[1] }
      'L' { $gp.AddLine($cx, $cy, $a[0], $a[1]); $cx = $a[0]; $cy = $a[1] }
      'C' { $gp.AddBezier($cx, $cy, $a[0], $a[1], $a[2], $a[3], $a[4], $a[5]); $cx = $a[4]; $cy = $a[5] }
      'Z' { $gp.CloseFigure() }
      default { throw "Unsupported SVG path command: $($c.cmd)" }
    }
  }
  return $gp
}

function Save-Png([int]$size, [string]$path, [System.Drawing.Color]$color) {
  $scale = $size / 50.0   # viewBox is 0..50
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.ScaleTransform($scale, $scale)
  $gp = New-IconPath
  $brush = New-Object System.Drawing.SolidBrush($color)
  $g.FillPath($brush, $gp)
  $brush.Dispose(); $gp.Dispose(); $g.Dispose()
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

$black = [System.Drawing.Color]::FromArgb(255, 0, 0, 0)
$accentBlue = [System.Drawing.Color]::FromArgb(255, 0x71, 0x99, 0xF2)

# 1) Render black PNGs for the app icon (all sizes).
$sizes = @(512, 256, 128, 64, 48, 32, 24, 16)
$png = @{}
foreach ($s in $sizes) {
  $p = Join-Path $tmpDir ("icon_{0}.png" -f $s)
  Save-Png $s $p $black
  $png[$s] = $p
}

# 2) build/icon.png = black 512.
Copy-Item -LiteralPath $png[512] -Destination (Join-Path $buildDir 'icon.png') -Force

# 3) build/icon.ico = black multi-size.
$icoSizes = @(256, 128, 64, 48, 32, 24, 16)
$entries = @()
foreach ($s in $icoSizes) {
  $entries += ,@{ size = $s; bytes = [System.IO.File]::ReadAllBytes($png[$s]) }
}
$count = $entries.Count
$dataOffset = 6 + 16 * $count
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($ms)
$bw.Write([uint16]0)        # reserved
$bw.Write([uint16]1)        # type: icon
$bw.Write([uint16]$count)
$offset = $dataOffset
foreach ($e in $entries) {
  $dim = [byte]$(if ($e.size -ge 256) { 0 } else { $e.size })   # 0 => 256
  $bw.Write([byte]$dim)      # width
  $bw.Write([byte]$dim)      # height
  $bw.Write([byte]0)         # color count
  $bw.Write([byte]0)         # reserved
  $bw.Write([uint16]1)       # planes
  $bw.Write([uint16]32)      # bit count (RGBA)
  $bw.Write([uint32]$e.bytes.Length)
  $bw.Write([uint32]$offset)
  $offset += $e.bytes.Length
}
foreach ($e in $entries) { $bw.Write($e.bytes) }
$bw.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $buildDir 'icon.ico'), $ms.ToArray())
$bw.Dispose(); $ms.Dispose()

# 4) Tray icon = accent-blue 32 (reference copy + base64 for embedding).
$trayPath = Join-Path $buildDir 'tray-32.png'
Save-Png 32 $trayPath $accentBlue
$trayB64 = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($trayPath))

# 5) Window (title bar / taskbar) icon = accent-blue 256 (visible on dark title bars).
$windowPath = Join-Path $buildDir 'window-icon.png'
Save-Png 256 $windowPath $accentBlue
$windowB64 = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($windowPath))

"Wrote $buildDir\icon.png"
"Wrote $buildDir\icon.ico"
"Wrote $buildDir\tray-32.png"
"Wrote $buildDir\window-icon.png"
"TRAY_BASE64=$trayB64"
"WINDOW_BASE64=$windowB64"
