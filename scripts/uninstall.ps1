# Removes RouterDeck. Data, including router backups, is kept unless -RemoveData is given.
param([switch]$RemoveData)
$ErrorActionPreference = 'Stop'
if (Get-NetTCPConnection -LocalPort 47800 -State Listen -ErrorAction SilentlyContinue) { throw 'RouterDeck is running. Stop it under Settings first.' }
$link = Join-Path ([Environment]::GetFolderPath('Programs')) 'RouterDeck.lnk'
if (Test-Path $link) { Remove-Item $link }
foreach ($part in 'server', 'dist', 'package.json', 'node-path.txt', 'launch.ps1') { $p = Join-Path $PSScriptRoot $part; if (Test-Path $p) { Remove-Item $p -Recurse -Force } }
if ($RemoveData) { $p = Join-Path $PSScriptRoot 'data'; if (Test-Path $p) { Remove-Item $p -Recurse -Force } }
Write-Output 'RouterDeck was removed.'
