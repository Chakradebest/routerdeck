# Starts the RouterDeck service if needed, then opens its window.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$tokenFile = Join-Path $root 'data\access-token'
function Test-Running { [bool](Get-NetTCPConnection -LocalPort 47800 -LocalAddress 127.0.0.1 -State Listen -ErrorAction SilentlyContinue) }
if (-not (Test-Running)) {
  $node = (Get-Content (Join-Path $root 'node-path.txt') -Raw).Trim()
  Start-Process $node -ArgumentList '--disable-warning=ExperimentalWarning', 'server/main.ts' -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardError (Join-Path $root 'data\error.log') -RedirectStandardOutput (Join-Path $root 'data\output.log')
  for ($i = 0; $i -lt 40 -and -not (Test-Running); $i++) { Start-Sleep -Milliseconds 250 }
}
if (-not (Test-Running)) {
  Add-Type -AssemblyName PresentationFramework
  [void][Windows.MessageBox]::Show("RouterDeck could not start. Details are in $root\data\error.log", 'RouterDeck')
  exit 1
}
$url = 'http://127.0.0.1:47800/login?t=' + (Get-Content $tokenFile -Raw).Trim()
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
if (Test-Path $edge) { Start-Process $edge "--app=$url" } else { Start-Process $url }
