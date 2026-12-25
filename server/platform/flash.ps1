# Started by RouterDeck with administrator rights, after the owner typed the confirmation and approved the Windows prompt.
# Sends one checked firmware file to one hardware address, through Netgear's own recovery protocol.
param([string]$Tool, [string]$Image, [string]$Sha, [string]$Mac, [string]$AdapterMac, [string]$Result)
$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'RouterDeck: installing firmware'
function Complete-Run([string]$Text) { Set-Content -LiteralPath $Result -Value $Text -Encoding Ascii }
try {
  if ((Get-FileHash -LiteralPath $Image -Algorithm SHA256).Hash -ne $Sha) { Complete-Run 'changed'; exit 1 }
  $want = $AdapterMac.Replace('-', ':').ToLower()
  $line = & $Tool -L | Where-Object { $_.ToLower().Contains($want) } | Select-Object -First 1
  if (-not $line) { Complete-Run 'adapter'; Write-Host 'The network port was not found.'; Read-Host 'Press Enter to close'; exit 1 }
  $port = ($line.Trim() -split '\s+')[0]
  Write-Host ''
  Write-Host '  1. The router must be OFF now.' -ForegroundColor Yellow
  Write-Host '  2. When you see "Waiting for Ethernet connection", switch it ON.' -ForegroundColor Yellow
  Write-Host '  3. Do not touch the power or the cable until this window says it is finished.' -ForegroundColor Yellow
  Write-Host ''
  Read-Host 'Is the router off? Press Enter to begin'
  & $Tool -i $port -m $Mac -f $Image
  $code = $LASTEXITCODE
  Complete-Run "$code"
  Write-Host ''
  if ($code -eq 0) { Write-Host 'Finished. Wait 5 minutes. If the router has not restarted by then, switch it off and on once.' -ForegroundColor Green }
  else { Write-Host 'It did not finish. Switch the router off, and try again from RouterDeck.' -ForegroundColor Red }
  Read-Host 'Press Enter to close'
} catch { Complete-Run 'error'; Write-Host $_ -ForegroundColor Red; Read-Host 'Press Enter to close' }
