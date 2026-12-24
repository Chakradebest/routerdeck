import { spawn } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { Resolver } from 'node:dns/promises';
import { randomBytes } from 'node:crypto';
import { powershellJson, run } from './platform/exec.ts';
import { parseInterfaces, parseNetworks } from './analysis/netsh.ts';
import { assertHost, normaliseMac } from './safety.ts';
import type { AccessPoint, DnsReport, NetworkInfo, WifiInterface } from './types.ts';

export async function wifiInterface(): Promise<WifiInterface | undefined> {
  const { stdout } = await run('netsh', ['wlan', 'show', 'interfaces']);
  const list = parseInterfaces(stdout);
  return list.find((w) => w.state === 'connected') ?? list[0];
}

export async function scanWifi(): Promise<AccessPoint[]> {
  const { code, stdout } = await run('netsh', ['wlan', 'show', 'networks', 'mode=bssid']);
  const aps = parseNetworks(stdout);
  if (code !== 0 || aps.length === 0) {
    throw new Error(/location/i.test(stdout)
      ? 'Windows blocked the Wi-Fi scan. Turn on Location services for desktop apps in Settings > Privacy & security > Location.'
      : 'Windows returned no readable Wi-Fi networks. Check that Wi-Fi is on and that Windows uses English for netsh output.');
  }
  return aps;
}

export interface Neighbour { ip: string; mac: string; online: boolean }

export async function networkInfo(): Promise<{ info?: NetworkInfo; neighbours: Neighbour[] }> {
  type Raw = {
    cfg: { alias: string; index: number; desc: string; ip: string; prefix: number; gw: string; dns: string[]; category: string } | null;
    fw: { name: string; enabled: boolean }[]; neigh: { ip: string; mac: string; state: string }[];
  };
  const raw = await powershellJson<Raw>(`
    $route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object { $_.RouteMetric + $_.InterfaceMetric } | Select-Object -First 1
    $cfg = $null; $neigh = @()
    if ($route) {
      $i = $route.InterfaceIndex; $a = Get-NetAdapter -InterfaceIndex $i -ErrorAction SilentlyContinue
      $ip = Get-NetIPAddress -InterfaceIndex $i -AddressFamily IPv4 | Select-Object -First 1
      $p = Get-NetConnectionProfile -InterfaceIndex $i -ErrorAction SilentlyContinue
      $cfg = @{ alias=$route.InterfaceAlias; index=$i; desc="$($a.InterfaceDescription)"; ip=$ip.IPAddress; prefix=[int]$ip.PrefixLength; gw=$route.NextHop
        dns=@((Get-DnsClientServerAddress -InterfaceIndex $i -AddressFamily IPv4).ServerAddresses); category="$($p.NetworkCategory)" }
      $neigh = @(Get-NetNeighbor -InterfaceIndex $i -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.LinkLayerAddress -and $_.LinkLayerAddress -notmatch '^(00-00-00|FF-FF-FF|01-00-5E)' -and $_.State -ne 'Unreachable' } |
        ForEach-Object { @{ ip=$_.IPAddress; mac=$_.LinkLayerAddress; state="$($_.State)" } })
    }
    $fw = @(Get-NetFirewallProfile | ForEach-Object { @{ name="$($_.Name)"; enabled=($_.Enabled -eq 'True') } })
    @{ cfg=$cfg; fw=$fw; neigh=$neigh } | ConvertTo-Json -Depth 5 -Compress`);
  const neighbours = raw.neigh.map((n) => ({ ip: n.ip, mac: normaliseMac(n.mac), online: n.state !== 'Stale' }));
  if (!raw.cfg) return { neighbours };
  const c = raw.cfg;
  return {
    neighbours,
    info: {
      interfaceAlias: c.alias, interfaceDescription: c.desc, ipv4: c.ip, prefix: c.prefix, gateway: c.gw, dns: c.dns, category: c.category,
      gatewayMac: neighbours.find((n) => n.ip === c.gw)?.mac, firewall: raw.fw,
    },
  };
}

/** Requires a TTL because Windows ping exits 0 for "Destination host unreachable". */
export function parsePing(stdout: string): number | null {
  const m = /[=<]\s*(\d+)\s*ms\b.*TTL=/i.exec(stdout);
  return m ? Number(m[1]) : null;
}
export async function ping(host: string, timeoutMs = 1500): Promise<number | null> {
  return parsePing((await run('ping', ['-n', '1', '-w', String(timeoutMs), assertHost(host)], timeoutMs + 4000)).stdout);
}

export function subnetHosts(ip: string, prefix: number): string[] {
  if (prefix < 24 || prefix > 30) return [];
  const toInt = (s: string) => s.split('.').reduce((n, p) => n * 256 + Number(p), 0);
  const size = 2 ** (32 - prefix), base = Math.floor(toInt(ip) / size) * size;
  return Array.from({ length: size - 2 }, (_, i) => base + i + 1).map((n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.'));
}
export async function sweep(hosts: string[]): Promise<void> {
  const queue = [...hosts];
  await Promise.all(Array.from({ length: 24 }, async () => {
    for (let h = queue.pop(); h; h = queue.pop()) await ping(h, 600).catch(() => null);
  }));
}

const resolverFor = (server?: string) => {
  const r = new Resolver({ timeout: 2500, tries: 1 });
  if (server) r.setServers([server]);
  return r;
};
export async function reverseName(ip: string, server?: string): Promise<string | undefined> {
  try { return (await resolverFor(server).reverse(ip))[0]?.replace(/\.(lan|local|home)$/i, ''); } catch { return undefined; }
}

const AD_HOSTS = ['doubleclick.net', 'googleadservices.com', 'pagead2.googlesyndication.com', 'app-measurement.com'];
const isSinkhole = (a: string) => a === '0.0.0.0' || a.startsWith('127.');
const dnsCode = (e: unknown) => (e as { code?: string }).code ?? 'failed';

export async function checkDns(servers: string[]): Promise<DnsReport> {
  const timed = await Promise.all(servers.map(async (server) => {
    const t = performance.now();
    try { await resolverFor(server).resolve4('example.com'); return { server, ms: Math.round(performance.now() - t) }; }
    catch (e) { return { server, error: dnsCode(e) }; }
  }));
  const working = timed.find((s) => !s.error)?.server;
  const report: DnsReport = { servers: timed, checkedAt: Date.now(), blockedHosts: [], testedHosts: AD_HOSTS };
  if (!working) return report;
  const r = resolverFor(working);
  let answered = 0;
  for (const h of AD_HOSTS) {
    try { answered++; if ((await r.resolve4(h)).every(isSinkhole)) report.blockedHosts.push(h); }
    catch (e) { if (['ENOTFOUND', 'ENODATA', 'EREFUSED'].includes(dnsCode(e))) report.blockedHosts.push(h); else answered--; }
  }
  if (answered === AD_HOSTS.length) report.blocksAds = report.blockedHosts.length >= AD_HOSTS.length / 2;
  try { await r.resolve4(`routerdeck-${randomBytes(8).toString('hex')}.com`); report.hijacksMissing = true; }
  catch (e) { if (dnsCode(e) === 'ENOTFOUND') report.hijacksMissing = false; }
  return report;
}

export interface SsdpHit { ip: string; server: string; type: string; location: string }
export function ssdpSearch(ms = 3000): Promise<SsdpHit[]> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4');
    const hits = new Map<string, SsdpHit>();
    const finish = () => { try { socket.close(); } catch { /* already closed */ } resolve([...hits.values()]); };
    socket.on('error', finish);
    socket.on('message', (msg, from) => {
      const h = (n: string) => new RegExp(`^${n}:\\s*(.*)$`, 'im').exec(msg.toString('latin1'))?.[1]?.trim() ?? '';
      const hit = { ip: from.address, server: h('server').slice(0, 200), type: h('st').slice(0, 200), location: h('location').slice(0, 300) };
      if (hits.size < 200) hits.set(`${hit.ip}|${hit.type}`, hit);
    });
    socket.bind(0, () => {
      for (const st of ['urn:schemas-upnp-org:device:InternetGatewayDevice:1', 'urn:schemas-upnp-org:device:InternetGatewayDevice:2', 'upnp:rootdevice'])
        socket.send(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`, 1900, '239.255.255.250');
      setTimeout(finish, ms);
    });
  });
}

/** One long-lived PowerShell process, because starting one per sample would waste CPU. */
export function watchTraffic(onSample: (alias: string, rx: number, tx: number) => void): () => void {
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

export async function traceroute(host: string): Promise<string> {
  return (await run('tracert', ['-d', '-h', '15', '-w', '800', assertHost(host)], 60_000)).stdout.trim();
}
export async function lookup(host: string): Promise<string> {
  const r = resolverFor();
  const [a, aaaa] = await Promise.allSettled([r.resolve4(assertHost(host)), r.resolve6(host)]);
  const show = (n: string, x: PromiseSettledResult<string[]>) => (x.status === 'fulfilled' ? x.value.map((v) => `${n}  ${v}`) : [`${n}  ${dnsCode(x.reason)}`]);
  return [...show('A   ', a), ...show('AAAA', aaaa)].join('\n');
}
