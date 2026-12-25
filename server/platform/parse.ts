import type { AccessPoint, WifiInterface } from '../types.ts';

/** Everything the app needs to know about this computer's network, in one shape for every system. */
export interface RawNetwork {
  routes: { alias: string; index: string; gw: string; metric: number }[];
  ips: { index: string; ip: string; prefix: number }[]; dns: { index: string; servers: string[] }[];
  adapters: { name: string; index: string; desc: string; up: boolean; wired: boolean; metric: number }[];
  profiles: { index: string; category: string }[]; fw: { name: string; enabled: boolean }[]; neigh: { index: string; ip: string; mac: string; state: string }[];
}
export interface Platform {
  name: 'windows' | 'macos' | 'linux';
  network(): Promise<RawNetwork>;
  wifi(): Promise<WifiInterface | undefined>;
  accessPoints(): Promise<AccessPoint[]>;
  pingArgs(host: string, timeoutMs: number): string[];
  trace(host: string): [string, string[]][];
  watchTraffic(onSample: (alias: string, rx: number, tx: number) => void): () => void;
}

const dbmToPct = (dbm: number) => Math.max(0, Math.min(100, Math.round(2 * (dbm + 100))));
export const padMac = (m: string) => m.split(':').map((x) => x.padStart(2, '0')).join(':').toLowerCase();
const maskBits = (hex: string) => Number.parseInt(hex, 16).toString(2).replaceAll('0', '').length;

/* ---------- Linux ---------- */
interface IpRoute { dst: string; gateway?: string; dev: string; metric?: number }
interface IpAddr { ifname: string; operstate?: string; addr_info?: { local?: string; prefixlen?: number }[] }
interface IpNeigh { dst: string; dev: string; lladdr?: string; state?: string[] }
export function linuxNetwork(routes: IpRoute[], addrs: IpAddr[], neigh: IpNeigh[], resolv: string, kinds: Record<string, 'wired' | 'wifi' | 'other'>): RawNetwork {
  const metric = (dev: string) => routes.find((r) => r.dev === dev)?.metric ?? 0, servers = [...resolv.matchAll(/^nameserver\s+([\d.]+)/gm)].map((m) => m[1]!);
  return {
    routes: routes.filter((r) => r.dst === 'default' && r.gateway).map((r) => ({ alias: r.dev, index: r.dev, gw: r.gateway!, metric: r.metric ?? 0 })),
    ips: addrs.flatMap((a) => (a.addr_info ?? []).filter((i) => i.local).map((i) => ({ index: a.ifname, ip: i.local!, prefix: i.prefixlen ?? 32 }))),
    dns: addrs.map((a) => ({ index: a.ifname, servers })),
    adapters: addrs.map((a) => ({ name: a.ifname, index: a.ifname, desc: a.ifname, up: a.operstate === 'UP' || (a.addr_info ?? []).length > 0, wired: kinds[a.ifname] === 'wired', metric: metric(a.ifname) })),
    profiles: [], fw: [],
    neigh: neigh.filter((n) => n.lladdr && !n.state?.includes('FAILED')).map((n) => ({ index: n.dev, ip: n.dst, mac: n.lladdr!, state: n.state?.includes('STALE') ? 'Stale' : 'Reachable' })),
  };
}
/** nmcli separates fields with ":" and escapes the ones inside a value. */
export function linuxWifi(text: string): { aps: AccessPoint[]; own?: AccessPoint & { rate?: number } } {
  const aps: (AccessPoint & { rate?: number })[] = []; let own: (AccessPoint & { rate?: number }) | undefined;
  for (const line of text.split('\n').filter(Boolean)) {
    const [use, ssid, bssid, chan, freq, signal, security, rate] = line.split(/(?<!\\):/).map((x) => x.replaceAll('\\:', ':').replaceAll('\\\\', '\\'));
    const mhz = Number.parseInt(freq ?? '', 10), channel = Number(chan);
    if (!bssid || !channel) continue;
    const s = security ?? '', authentication = s === '' || s === '--' ? 'Open' : /WPA3/.test(s) && /WPA2/.test(s) ? 'WPA2/WPA3-Personal' : /WPA3/.test(s) ? 'WPA3-Personal' : /WPA2/.test(s) ? 'WPA2-Personal' : /WPA/.test(s) ? 'WPA-Personal' : s;
    const ap = { ssid: ssid ?? '', bssid: bssid.toLowerCase(), authentication, encryption: '', signalPct: Number(signal) || 0, radio: '', band: mhz < 3000 ? '2.4 GHz' : mhz < 5925 ? '5 GHz' : '6 GHz', channel, rate: Number.parseFloat(rate ?? '') || undefined };
    aps.push(ap); if (use === '*') own = ap;
  }
  return { aps, own };
}

/* ---------- macOS ---------- */
export function macNetwork(t: { routes: string; ifconfig: string; ports: string; dns: string; arp: string; firewall: string }): RawNetwork {
  const routes = [...t.routes.matchAll(/^default\s+(\d+\.\d+\.\d+\.\d+)\s+\S+\s+(\S+)/gm)].map((m, i) => ({ alias: m[2]!, index: m[2]!, gw: m[1]!, metric: i }));
  const servers = [...new Set([...t.dns.matchAll(/nameserver\[\d+\]\s*:\s*([\d.]+)\s*$/gm)].map((m) => m[1]!))].slice(0, 3);
  const ports = new Map([...t.ports.matchAll(/Hardware Port: (.+)\nDevice: (\S+)/g)].map((m) => [m[2]!, m[1]!]));
  const blocks = t.ifconfig.split(/\n(?=\S)/).map((b) => ({ name: /^(\S+?):/.exec(b)?.[1] ?? '', text: b })).filter((b) => b.name);
  const ips = blocks.flatMap((b) => [...b.text.matchAll(/\binet (\d+\.\d+\.\d+\.\d+) netmask 0x([0-9a-f]+)/g)].map((m) => ({ index: b.name, ip: m[1]!, prefix: maskBits(m[2]!) })));
  return {
    routes, ips, dns: blocks.map((b) => ({ index: b.name, servers })), profiles: [],
    adapters: blocks.map((b) => { const port = ports.get(b.name) ?? ''; return { name: port || b.name, index: b.name, desc: port, up: /status: active/.test(b.text), wired: port !== '' && !/wi-?fi|bridge|bluetooth|iphone/i.test(port), metric: routes.find((r) => r.index === b.name)?.metric ?? 0 }; }),
    fw: /State = \d/.test(t.firewall) ? [{ name: 'macOS', enabled: !/State = 0/.test(t.firewall) }] : [],
    neigh: [...t.arp.matchAll(/\((\d+\.\d+\.\d+\.\d+)\) at ([0-9a-f:]+) on (\S+)/gi)].map((m) => ({ index: m[3]!, ip: m[1]!, mac: padMac(m[2]!), state: 'Reachable' })),
  };
}
interface MacAp { _name?: string; spairport_network_channel?: string; spairport_security_mode?: string; spairport_signal_noise?: string; spairport_network_phymode?: string; spairport_network_rate?: number }
interface MacWifi { SPAirPortDataType?: { spairport_airport_interfaces?: { _name?: string; spairport_current_network_information?: MacAp; spairport_airport_other_local_wireless_networks?: MacAp[] }[] }[] }
export function macWifi(json: string): { aps: AccessPoint[]; own?: WifiInterface } {
  const list = (JSON.parse(json) as MacWifi).SPAirPortDataType?.flatMap((x) => x.spairport_airport_interfaces ?? []) ?? [];
  const card = list.find((i) => i.spairport_current_network_information) ?? list[0];
  const convert = (a: MacAp, i: number): AccessPoint | undefined => {
    const channel = Number.parseInt(a.spairport_network_channel ?? '', 10), dbm = Number.parseInt(a.spairport_signal_noise ?? '', 10), mode = a.spairport_security_mode ?? '';
    if (!channel) return undefined;
    // macOS hides names and addresses from apps without location access. A stable stand-in keeps them apart.
    const ssid = !a._name || /redacted/i.test(a._name) ? '' : a._name;
    return { ssid, bssid: `unknown-${i}`, authentication: /none/.test(mode) ? 'Open' : /wpa3.*transition|wpa2_wpa3/.test(mode) ? 'WPA2/WPA3-Personal' : /wpa3/.test(mode) ? 'WPA3-Personal' : /wpa2/.test(mode) ? 'WPA2-Personal' : /wpa/.test(mode) ? 'WPA-Personal' : mode.replace('spairport_security_mode_', ''), encryption: '', signalPct: Number.isFinite(dbm) ? dbmToPct(dbm) : 0, radio: a.spairport_network_phymode ?? '', band: /2GHz/.test(a.spairport_network_channel ?? '') ? '2.4 GHz' : /6GHz/.test(a.spairport_network_channel ?? '') ? '6 GHz' : '5 GHz', channel };
  };
  const now = card?.spairport_current_network_information, cur = now ? convert(now, 0) : undefined;
  const aps = [now, ...(card?.spairport_airport_other_local_wireless_networks ?? [])].flatMap((a, i) => (a ? convert(a, i) ?? [] : []));
  const own: WifiInterface | undefined = card ? { name: card._name ?? 'Wi-Fi', state: cur ? 'connected' : 'disconnected', ...(cur ? { ssid: cur.ssid || undefined, band: cur.band, channel: cur.channel, radio: cur.radio, authentication: cur.authentication, signalPct: cur.signalPct, rssi: Number.parseInt(now!.spairport_signal_noise ?? '', 10), rxMbps: now!.spairport_network_rate } : {}) } : undefined;
  return { aps, own };
}
export function macTraffic(text: string): { name: string; rx: number; tx: number }[] {
  const lines = text.split('\n'), head = lines[0]?.trim().split(/\s+/) ?? [], fromEnd = (n: string) => head.length - head.indexOf(n);
  return lines.filter((l) => /<Link#\d+>/.test(l)).map((l) => { const c = l.trim().split(/\s+/); return { name: c[0]!.replace('*', ''), rx: Number(c[c.length - fromEnd('Ibytes')]), tx: Number(c[c.length - fromEnd('Obytes')]) }; }).filter((x) => Number.isFinite(x.rx) && Number.isFinite(x.tx));
}
