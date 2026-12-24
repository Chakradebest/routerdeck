# Installs or updates RouterDeck for the current user. Needs no administrator rights. Existing data is kept.
param([string]$Target = (Join-Path $env:USERPROFILE 'Apps\RouterDeck'))
$ErrorActionPreference = 'Stop'
$source = Split-Path $PSScriptRoot -Parent
$node = (Get-Command node -ErrorAction Stop).Source
if ([int]((& $node --version).TrimStart('v').Split('.')[0]) -lt 24) { throw 'RouterDeck needs Node.js 24 or newer.' }
if (-not (Test-Path (Join-Path $source 'dist\index.html'))) { throw 'Run "npm ci" and "npm run build" first.' }
if (Get-NetTCPConnection -LocalPort 47800 -State Listen -ErrorAction SilentlyContinue) { throw 'RouterDeck is running. Stop it under Settings, then run this again.' }

New-Item -ItemType Directory -Force $Target | Out-Null
foreach ($part in 'server', 'dist') {
  $old = Join-Path $Target $part
  if (Test-Path $old) { Remove-Item $old -Recurse -Force }
  Copy-Item (Join-Path $source $part) $old -Recurse
}
Copy-Item (Join-Path $source 'package.json') $Target -Force
Copy-Item (Join-Path $PSScriptRoot 'launch.ps1'), (Join-Path $PSScriptRoot 'uninstall.ps1') $Target -Force
Set-Content (Join-Path $Target 'node-path.txt') $node -Encoding UTF8

# Only this Windows account may read the data, because router backups contain passwords.
$data = Join-Path $Target 'data'
New-Item -ItemType Directory -Force $data | Out-Null
& icacls $data /inheritance:r /grant:r "$($env:USERNAME):(OI)(CI)F" 'SYSTEM:(OI)(CI)F' /Q | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not restrict access to the data folder.' }

$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'RouterDeck.lnk'))
$link.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$link.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Target\launch.ps1`""
$link.WorkingDirectory = $Target
$link.WindowStyle = 7
$link.IconLocation = "$env:SystemRoot\System32\netcenter.dll,0"
$link.Save()
Write-Output "Installed to $Target. Open RouterDeck from the Start menu."
