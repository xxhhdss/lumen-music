$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$buildDir = Join-Path $PSScriptRoot "..\build"
$publicDir = Join-Path $PSScriptRoot "..\public"
New-Item -ItemType Directory -Force -Path $buildDir | Out-Null
New-Item -ItemType Directory -Force -Path $publicDir | Out-Null

$masterPath = Join-Path $buildDir "icon-master.jpg"
if (-not (Test-Path $masterPath)) {
  throw "Missing icon master artwork: $masterPath"
}

$masterImg = [System.Drawing.Image]::FromFile($masterPath)

function Render-LumenIcon([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  [float]$s = $size
  [float]$pad = $s * 0.035
  [float]$w = $s - $pad * 2
  [float]$end = $pad + $w
  [float]$r = $w * 0.225
  [float]$d = $r * 2
  [float]$rightArc = $end - $d

  # Apple-style rounded squircle clip path
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc($pad, $pad, $d, $d, 180, 90)
  $path.AddArc($rightArc, $pad, $d, $d, 270, 90)
  $path.AddArc($rightArc, $rightArc, $d, $d, 0, 90)
  $path.AddArc($pad, $rightArc, $d, $d, 90, 90)
  $path.CloseFigure()

  $g.SetClip($path)
  $destRect = [System.Drawing.RectangleF]::new($pad, $pad, $w, $w)
  $g.DrawImage($masterImg, $destRect)
  $g.ResetClip()

  # Delicate satin silver hairline rim so the black icon stays crisp on dark Windows taskbars
  [float]$rimW = [Math]::Max(1.0, $s * 0.016)
  $rimP1 = [System.Drawing.PointF]::new($pad, $pad)
  $rimP2 = [System.Drawing.PointF]::new($end, $end)
  $rimC1 = [System.Drawing.Color]::FromArgb(125, 255, 255, 255)
  $rimC2 = [System.Drawing.Color]::FromArgb(46, 255, 255, 255)
  $rimBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush -ArgumentList @($rimP1, $rimP2, $rimC1, $rimC2)
  $rimPen = New-Object System.Drawing.Pen($rimBrush, $rimW)
  $g.DrawPath($rimPen, $path)

  $rimPen.Dispose()
  $rimBrush.Dispose()
  $path.Dispose()
  $g.Dispose()
  return $bmp
}

# Save 256px PNG for Electron & in-app TitleBar branding
$png256 = Render-LumenIcon 256
$pngPath = Join-Path $buildDir "icon.png"
$publicPngPath = Join-Path $publicDir "icon.png"
$png256.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
$png256.Save($publicPngPath, [System.Drawing.Imaging.ImageFormat]::Png)
$png256.Dispose()

# Build multi-resolution .ico (PNG-encoded entries for crisp scaling in Windows 10/11)
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$entries = @()
foreach ($sz in $sizes) {
  $bmp = Render-LumenIcon $sz
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $entries += ,@($sz, $ms.ToArray())
  $ms.Dispose()
  $bmp.Dispose()
}

$masterImg.Dispose()

$icoPath = Join-Path $buildDir "icon.ico"
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)

$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]$entries.Count)

$offset = 6 + (16 * $entries.Count)
foreach ($e in $entries) {
  $sz = [int]$e[0]
  $bytes = [byte[]]$e[1]
  $bw.Write([byte]($(if ($sz -ge 256) { 0 } else { $sz })))
  $bw.Write([byte]($(if ($sz -ge 256) { 0 } else { $sz })))
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([UInt16]1)
  $bw.Write([UInt16]32)
  $bw.Write([UInt32]$bytes.Length)
  $bw.Write([UInt32]$offset)
  $offset += $bytes.Length
}
foreach ($e in $entries) {
  $bw.Write([byte[]]$e[1])
}
$bw.Flush()
$bw.Close()
$fs.Close()

Write-Host "[make-icon] Created $pngPath, $publicPngPath, and $icoPath"
