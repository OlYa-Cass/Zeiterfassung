# Local server for development: http://localhost:8092/ (opens in Chrome).
# Service Workers need a "secure" address: https or localhost, so plain file:// does not work.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File start.ps1 [-Port 8092] [-NoBrowser]
# Keep this file ASCII-only (Windows PowerShell 5.1 reads .ps1 without BOM as ANSI).
# Ports 8090/8091 are used by the sticky-wall projects.
param(
    [int]$Port = 8092,
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$Url = "http://localhost:$Port/"
$Types = @{
    '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
    '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
    '.png' = 'image/png'; '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'
    '.woff2' = 'font/woff2'
}

function Open-Chrome([string]$Address) {
    $candidates = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    )
    $chrome = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
    if ($chrome) { Start-Process -FilePath $chrome -ArgumentList $Address } else { Start-Process $Address }
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($Url)
try { $listener.Start() } catch {
    Write-Host "Port $Port is busy - opening the running server."
    if (-not $NoBrowser) { Open-Chrome $Url }
    exit
}
Write-Host "Zeiterfassung (local, test data only): $Url  (Ctrl+C to stop)"
if (-not $NoBrowser) { Open-Chrome $Url }

# Trailing backslash, so that a sibling folder like "zeiterfassung2" does not match.
$rootFull = [IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'
while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
        $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
        if ($path.EndsWith('/')) { $path += 'index.html' }
        $file = [IO.Path]::GetFullPath((Join-Path $Root $path.TrimStart('/')))
        $hidden = $path -match '/\.'   # never serve .git, .gitignore and other dot files
        if ($hidden -or -not $file.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase) -or
            -not (Test-Path -LiteralPath $file -PathType Leaf)) {
            $res.StatusCode = 404
        } else {
            $bytes = [IO.File]::ReadAllBytes($file)
            $ext = [IO.Path]::GetExtension($file).ToLower()
            $res.ContentType = if ($Types.ContainsKey($ext)) { $Types[$ext] } else { 'application/octet-stream' }
            $res.Headers['Cache-Control'] = 'no-store'
            $res.OutputStream.Write($bytes, 0, $bytes.Length)
        }
    } catch {
        $res.StatusCode = 500
    } finally {
        $res.Close()
    }
}
