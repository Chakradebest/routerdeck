import { createSocket } from 'node:dgram';
import { Resolver } from 'node:dns/promises';
import { randomBytes } from 'node:crypto';
import { run } from './platform/exec.ts';
import { system } from './platform/index.ts';
import type { RawNetwork } from './platform/parse.ts';
import { assertHost, normaliseMac, sameRouter } from './safety.ts';
import type { DnsReport, NetworkInfo, WiredPort } from './types.ts';

export const wifiInterface = () => system.wifi();
export const scanWifi = () => system.accessPoints();
export const watchTraffic = system.watchTraffic;

export interface Neighbour { ip: string; mac: string; online: boolean; iface: string }
export interface NetworkView { info?: NetworkInfo; neighbours: Neighbour[]; gateways: string[]; ports: WiredPort[]; internetVia?: string; onMain: boolean }

/** Picks the main network by its protected router, so a spare router on the cable is never mistaken for it. */
export function interpretNetwork(raw: RawNetwork, protectedMacs: string[]): NetworkView {
  const neighbours = raw.neigh.map((n) => ({ ip: n.ip, mac: normaliseMac(n.mac), online: n.state !== 'Stale', iface: n.index }));
  const routes = [...raw.routes].sort((a, b) => a.metric - b.metric);
  const gwMac = (r: { gw: string; index: string }) => neighbours.find((n) => n.ip === r.gw && n.iface === r.index)?.mac;
  const main = routes.find((r) => protectedMacs.some((p) => sameRouter(p, gwMac(r) ?? '')));
  const chosen = main ?? routes[0];
  const ports = raw.adapters.filter((a) => a.wired).map((a): WiredPort => ({
    name: a.name, description: a.desc, connected: a.up, metric: a.metric, address: a.up ? raw.ips.find((i) => i.index === a.index)?.ip ?? '' : '',
    gateway: a.up ? routes.find((r) => r.index === a.index)?.gw ?? '' : '', neighbours: a.up ? neighbours.filter((n) => n.iface === a.index).map(({ ip, mac }) => ({ ip, mac })) : [],
  }));
  const view: NetworkView = { neighbours, ports, gateways: routes.map((r) => r.gw), internetVia: routes[0]?.alias, onMain: main !== undefined || protectedMacs.length === 0 };
  if (!chosen) return view;
  const ip = raw.ips.find((i) => i.index === chosen.index), adapter = raw.adapters.find((a) => a.index === chosen.index);
  view.info = {
    interfaceAlias: chosen.alias, interfaceDescription: adapter?.desc ?? '', ipv4: ip?.ip ?? '', prefix: ip?.prefix ?? 32, gateway: chosen.gw, gatewayMac: gwMac(chosen),
    dns: raw.dns.find((d) => d.index === chosen.index)?.servers ?? [], category: raw.profiles.find((p) => p.index === chosen.index)?.category ?? '', firewall: raw.fw,
  };
  view.neighbours = neighbours;
  return view;
}

export async function networkInfo(protectedMacs: string[]): Promise<NetworkView> {
  return interpretNetwork(await system.network(), protectedMacs);
}

/** Requires a TTL, because Windows ping exits 0 for "Destination host unreachable". */
export function parsePing(stdout: string): number | null {
  const m = /[=<]\s*([\d.]+)\s*ms\b/i.exec(stdout);
  return m && /ttl=/i.test(stdout) ? Number(m[1]) : null;
}
export async function ping(host: string, timeoutMs = 1500): Promise<number | null> {
  return parsePing((await run('ping', system.pingArgs(assertHost(host), timeoutMs), timeoutMs + 4000)).stdout);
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
export function ssdpSearch(ms = 3000, from?: string): Promise<SsdpHit[]> {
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
      if (from) try { socket.setMulticastInterface(from); } catch { /* fall back to the default route */ }
      for (const st of ['urn:schemas-upnp-org:device:InternetGatewayDevice:1', 'urn:schemas-upnp-org:device:InternetGatewayDevice:2', 'upnp:rootdevice'])
        socket.send(`M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`, 1900, '239.255.255.250');
      setTimeout(finish, ms);
    });
  });
}

export async function traceroute(host: string): Promise<string> {
  for (const [file, args] of system.trace(assertHost(host))) try { return (await run(file, args, 60_000)).stdout.trim(); } catch { /* try the next tool */ }
  return 'No trace tool is installed on this computer. On Linux, install "traceroute".';
}
export async function lookup(host: string): Promise<string> {
  const r = resolverFor();
  const [a, aaaa] = await Promise.allSettled([r.resolve4(assertHost(host)), r.resolve6(host)]);
  const show = (n: string, x: PromiseSettledResult<string[]>) => (x.status === 'fulfilled' ? x.value.map((v) => `${n}  ${v}`) : [`${n}  ${dnsCode(x.reason)}`]);
  return [...show('A   ', a), ...show('AAAA', aaaa)].join('\n');
}
