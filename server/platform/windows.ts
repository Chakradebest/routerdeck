import { spawn } from 'node:child_process';
import { powershellJson, run } from './exec.ts';
import { parseInterfaces, parseNetworks } from '../analysis/netsh.ts';
import type { Platform, RawNetwork } from './parse.ts';

/** One long-lived PowerShell process, because starting one per sample would waste CPU. */
function watchTraffic(onSample: (alias: string, rx: number, tx: number) => void): () => void {
  const script = `$ErrorActionPreference='SilentlyContinue';while($true){Get-NetAdapterStatistics|ForEach-Object{[Console]::Out.WriteLine("$($_.ReceivedBytes)\`t$($_.SentBytes)\`t$($_.Name)")};[Console]::Out.Flush();Start-Sleep 5}`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let buffer = '';
  child.on('error', () => undefined);
  child.stdout.setEncoding('utf8').on('data', (d: string) => {
    buffer += d;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const l of lines) {
      const [rx, tx, name] = l.split('\t');
      if (name) onSample(name, Number(rx), Number(tx));
    }
  });
  return () => { child.kill(); };
}

export const windows: Platform = {
  name: 'windows',
  async network() {
    const raw = await powershellJson<RawNetwork>(`
    $m = @{}; Get-NetIPInterface -AddressFamily IPv4 | ForEach-Object { $m[[int]$_.ifIndex] = [int]$_.InterfaceMetric }
    @{
      routes=@(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Where-Object { $_.NextHop -ne '0.0.0.0' } | ForEach-Object { @{ alias=$_.InterfaceAlias; index=[int]$_.ifIndex; gw=$_.NextHop; metric=[int]$_.RouteMetric + $m[[int]$_.ifIndex] } })
      ips=@(Get-NetIPAddress -AddressFamily IPv4 | ForEach-Object { @{ index=[int]$_.InterfaceIndex; ip=$_.IPAddress; prefix=[int]$_.PrefixLength } })
      dns=@(Get-DnsClientServerAddress -AddressFamily IPv4 | ForEach-Object { @{ index=[int]$_.InterfaceIndex; servers=@($_.ServerAddresses) } })
      adapters=@(Get-NetAdapter | ForEach-Object { @{ name=$_.Name; index=[int]$_.ifIndex; desc="$($_.InterfaceDescription)"; up=($_.Status -eq 'Up'); wired=($_.HardwareInterface -and "$($_.PhysicalMediaType)" -eq '802.3'); metric=$m[[int]$_.ifIndex] } })
      profiles=@(Get-NetConnectionProfile -ErrorAction SilentlyContinue | ForEach-Object { @{ index=[int]$_.InterfaceIndex; category="$($_.NetworkCategory)" } })
      fw=@(Get-NetFirewallProfile | ForEach-Object { @{ name="$($_.Name)"; enabled=($_.Enabled -eq 'True') } })
      neigh=@(Get-NetNeighbor -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.LinkLayerAddress -and $_.LinkLayerAddress -notmatch '^(00-00-00|FF-FF-FF|01-00-5E)' -and $_.State -notin 'Unreachable','Incomplete' } |
        ForEach-Object { @{ index=[int]$_.InterfaceIndex; ip=$_.IPAddress; mac=$_.LinkLayerAddress; state="$($_.State)" } })
    } | ConvertTo-Json -Depth 5 -Compress`);
    // Windows numbers its adapters. Other systems use names, so everything becomes text here.
    for (const list of [raw.routes, raw.ips, raw.dns, raw.adapters, raw.profiles, raw.neigh]) for (const x of list) x.index = String(x.index);
    return raw;
  },
  async wifi() { const list = parseInterfaces((await run('netsh', ['wlan', 'show', 'interfaces'])).stdout); return list.find((w) => w.state === 'connected') ?? list[0]; },
  async accessPoints() {
    const { code, stdout } = await run('netsh', ['wlan', 'show', 'networks', 'mode=bssid']), aps = parseNetworks(stdout);
    if (code !== 0 || aps.length === 0) throw new Error(/location/i.test(stdout)
      ? 'Windows blocked the Wi-Fi scan. Turn on Location services for desktop apps in Settings > Privacy & security > Location.'
      : 'Windows returned no readable Wi-Fi networks. Check that Wi-Fi is on and that Windows uses English.');
    return aps;
  },
  pingArgs: (host, ms) => ['-n', '1', '-w', String(ms), host],
  trace: (host) => [['tracert', ['-d', '-h', '15', '-w', '800', host]]],
  watchTraffic,
};
