# Draws the app icons (ring + clock hands) into icons/ with System.Drawing.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File tools\make-icons.ps1
# Keep this file ASCII-only (Windows PowerShell 5.1 reads .ps1 without BOM as ANSI).
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$OutDir = Join-Path (Split-Path -Parent $PSScriptRoot) 'icons'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$Orange   = [Drawing.Color]::FromArgb(0xF1, 0x5A, 0x24)
$Graphite = [Drawing.Color]::FromArgb(0x3A, 0x45, 0x50)
$Track    = [Drawing.Color]::FromArgb(0xD9, 0xD9, 0xD9)

# $Scale = share of the icon the ring takes. "maskable" icons are cut to a circle
# or squircle by Android, so everything must stay inside the central 80 %.
function New-Icon([int]$Size, [double]$Scale, [string]$Name) {
    $bmp = New-Object Drawing.Bitmap $Size, $Size
    $g = [Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([Drawing.Color]::White)

    $c = $Size / 2
    $r = $Size * $Scale / 2          # ring radius (middle of the stroke)
    $w = $Size * $Scale * 0.14       # ring thickness
    $rect = New-Object Drawing.RectangleF ([float]($c - $r)), ([float]($c - $r)), ([float](2 * $r)), ([float](2 * $r))

    $pen = New-Object Drawing.Pen $Track, ([float]$w)
    $g.DrawEllipse($pen, $rect)                       # grey track

    $pen = New-Object Drawing.Pen $Orange, ([float]$w)
    $pen.StartCap = [Drawing.Drawing2D.LineCap]::Round
    $pen.EndCap   = [Drawing.Drawing2D.LineCap]::Round
    $g.DrawArc($pen, $rect, -90, 290)                 # orange arc from 12 o'clock, clockwise

    $hand = New-Object Drawing.Pen $Graphite, ([float]($w * 0.6))
    $hand.StartCap = [Drawing.Drawing2D.LineCap]::Round
    $hand.EndCap   = [Drawing.Drawing2D.LineCap]::Round
    $g.DrawLine($hand, [float]$c, [float]$c, [float]$c, [float]($c - $r * 0.55))          # hand to 12
    $g.DrawLine($hand, [float]$c, [float]$c, [float]($c + $r * 0.4), [float]($c + $r * 0.2)) # hand to ~4

    $file = Join-Path $OutDir $Name
    $bmp.Save($file, [Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Host "written $file"
}

New-Icon 192 0.72 'icon-192.png'
New-Icon 512 0.72 'icon-512.png'
New-Icon 512 0.56 'icon-maskable-512.png'
