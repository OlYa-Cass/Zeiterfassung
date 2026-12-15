# Runs tests/test.html in headless Chrome and prints the result (PASS n / FAIL ...).
# Starts its own local server if none is running, uses a throw-away Chrome profile
# (your normal Chrome and its data are not touched).
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File tools\run-tests.ps1
# Keep this file ASCII-only (Windows PowerShell 5.1 reads .ps1 without BOM as ANSI).
param([int]$Port = 8092, [int]$DebugPort = 9333, [int]$TimeoutSec = 30)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot

$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
            "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
            "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") |
          Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
if (-not $chrome) { throw 'Chrome not found' }

# Own server only if the port is free
$server = $null
try { Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$Port/" -TimeoutSec 2 | Out-Null }
catch {
    $server = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $Root 'start.ps1'), '-Port', $Port, '-NoBrowser')
    Start-Sleep 2
}

$profileDir = Join-Path $env:TEMP ("zeiterfassung-tests-" + [guid]::NewGuid())
$browser = Start-Process $chrome -PassThru -ArgumentList @(
    '--headless=new', '--disable-gpu', "--remote-debugging-port=$DebugPort",
    "--user-data-dir=$profileDir", "http://localhost:$Port/tests/test.html")

# The page writes its result into the tab title; read it via the debugging port.
$title = ''
$deadline = (Get-Date).AddSeconds($TimeoutSec)
try {
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 500
        try {
            # PowerShell 5.1 passes a JSON array as ONE object, so loop with foreach
            $raw = (Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$DebugPort/json/list" -TimeoutSec 2).Content
            foreach ($tab in (ConvertFrom-Json $raw)) {
                if ($tab.type -eq 'page' -and $tab.url -like '*tests/test.html*' -and
                    ($tab.title -like 'PASS*' -or $tab.title -like 'FAIL*')) { $title = [string]$tab.title }
            }
            if ($title) { break }
        } catch { $lastError = $_.Exception.Message }
    }
} finally {
    Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" |
        Where-Object { $_.CommandLine -like "*$profileDir*" } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    if ($server) { Stop-Process -Id $server.Id -ErrorAction SilentlyContinue }
    Start-Sleep 1
    Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction SilentlyContinue
}

if (-not $title) { Write-Host "TIMEOUT: tests did not finish. Last error: $lastError"; exit 2 }
Write-Host $title
if ($title -like 'PASS*') { exit 0 } else { exit 1 }
