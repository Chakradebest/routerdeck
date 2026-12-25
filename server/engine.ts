import * as collect from './collect.ts';
import { analyseBand, ownNetworks } from './analysis/channels.ts';
import { securityFindings } from './analysis/security.ts';
import { summarise } from './analysis/stability.ts';
import { MODELS, OPENWRT_REVIEWED, verdictFor } from './compat.ts';
import { identify, portOpen } from './inspect.ts';
import { assertInspectable, isPrivateIPv4, normaliseMac, sameRouter } from './safety.ts';
import { Managed } from './managed.ts';
import type { Store } from './store.ts';
import type { AccessPoint, DnsReport, LanDevice, NetworkInfo, WifiInterface, WiredPort } from './types.ts';

export const INTERNET_TARGET = '1.1.1.1';
const HOUR = 3_600_000;

export class Engine {
  wifi?: WifiInterface; aps: AccessPoint[] = []; apsAt = 0; wifiError?: string;
  network?: NetworkInfo; networkError?: string; neighbours: collect.Neighbour[] = []; ports: WiredPort[] = []; internetVia?: string; onMain = true;
  dns?: DnsReport; upnp?: string[]; ssdp: collect.SsdpHit[] = []; rate?: { rx: number; tx: number };
  private counter?: { alias: string; ts: number; rx: number; tx: number };
  private timers: NodeJS.Timeout[] = []; private stopTraffic?: () => void; private outage = 0;
  private busy = new Set<string>();
  private store: Store; readonly startedAt = Date.now(); readonly managed: Managed;
  constructor(store: Store) { this.store = store; this.managed = new Managed(store, (ip, id) => this.guard(ip, id)); }

  start() {
    void this.refreshNetwork().then(() => { void this.samplePing(); void this.refreshDns(); });
    void this.refreshWifi();
    const every = (ms: number, f: () => Promise<unknown>) => this.timers.push(setInterval(() => { void f().catch((e) => console.error(e)); }, ms));
    every(10_000, () => this.samplePing());
    every(30_000, () => this.refreshNetwork());
    every(60_000, () => this.refreshWifi());
    every(20_000, () => this.managed.refreshAll());
    every(10 * 60_000, () => this.refreshDns());
    every(6 * HOUR, async () => this.store.prune(30));
    this.stopTraffic = collect.watchTraffic((a, rx, tx) => this.onCounter(a, rx, tx));
    this.store.prune(30);
  }
  stop() { this.timers.forEach(clearInterval); this.stopTraffic?.(); }

  /** Skips a run while the previous one is still going, so slow commands cannot pile up. */
  private async once(key: string, f: () => Promise<void>) {
    if (this.busy.has(key)) return;
    this.busy.add(key);
    try { await f(); } finally { this.busy.delete(key); }
  }

  onCounter(alias: string, rx: number, tx: number, ts = Date.now()) {
    if (alias !== this.network?.interfaceAlias) return;
    const prev = this.counter;
    this.counter = { alias, ts, rx, tx };
    if (!prev || prev.alias !== alias || rx < prev.rx || tx < prev.tx || ts - prev.ts < 1000 || ts - prev.ts > 30_000) return;
    const s = (ts - prev.ts) / 1000;
    this.rate = { rx: ((rx - prev.rx) * 8) / s, tx: ((tx - prev.tx) * 8) / s };
    this.store.addTraffic(this.rate.rx, this.rate.tx);
  }

  samplePing = () => this.once('ping', async () => {
    const [gw, net] = await Promise.all([this.network ? collect.ping(this.network.gateway) : null, collect.ping(INTERNET_TARGET)]);
    if (this.network) this.store.addPing('gateway', gw);
    this.store.addPing('internet', net);
    if (net === null) { if (++this.outage === 3) this.store.notify('warning', 'Internet is not responding', gw === null ? 'The router did not answer either, so the fault is on your local network or Wi-Fi.' : 'The router still answers, so the fault is likely beyond it.'); }
    else { if (this.outage >= 3) this.store.notify('good', 'Internet is responding again', `No reply for about ${this.outage * 10} seconds.`); this.outage = 0; }
  });

  refreshWifi = () => this.once('wifi', async () => {
    try { this.wifi = await collect.wifiInterface(); this.aps = await collect.scanWifi(); this.apsAt = Date.now(); this.wifiError = undefined; }
    catch (e) { this.wifiError = (e as Error).message; }
  });

  refreshNetwork = () => this.once('network', async () => {
    try {
      const v = await collect.networkInfo(this.protectedMacs()), { info, neighbours } = v;
      this.ports = v.ports; this.internetVia = v.internetVia; this.onMain = v.onMain; this.network = info; this.neighbours = neighbours; this.networkError = info ? undefined : 'This PC has no default gateway.';
      if (!info) return;
      // The first router ever seen is taken to be the main one and stays protected.
      if (info.gatewayMac && this.protectedMacs().length === 0) this.protect(info.gatewayMac);
      const main = neighbours.find((n) => n.ip === info.gateway && n.mac === info.gatewayMac)?.iface;
      // Only the main network's devices are recorded, not those of a spare router on the cable.
      if (this.onMain) this.recordDevices(neighbours.filter((n) => n.iface === main), info);
    } catch (e) { this.networkError = (e as Error).message; }
  });

  /** Devices only count as new once a full scan has recorded what was already there. */
  recordDevices(neighbours: collect.Neighbour[], info: NetworkInfo) {
    const baseline = this.store.setting('baseline', false);
    for (const n of neighbours) {
      if (this.store.seeDevice(n.mac, n.ip, n.online)) {
        if (baseline) this.store.notify('info', 'New device on your network', `${n.ip} (${n.mac})`);
        void collect.reverseName(n.ip, info.dns[0]).then((name) => { if (name) this.store.nameDevice(n.mac, name); });
      }
    }
  }

  refreshDns = () => this.once('dns', async () => { if (this.network) this.dns = await collect.checkDns(this.network.dns); });

  scanNetwork = () => this.once('scan', async () => {
    if (!this.network) throw new Error('This PC is not connected to a network.');
    const hosts = collect.subnetHosts(this.network.ipv4, this.network.prefix);
    if (hosts.length === 0) throw new Error(`Only networks from /24 to /30 are scanned. This one is /${this.network.prefix}.`);
    await collect.sweep(hosts);
    this.ssdp = await collect.ssdpSearch();
    this.upnp = [...new Set(this.ssdp.filter((h) => h.type.includes('InternetGatewayDevice')).map((h) => h.ip))];
    await this.refreshNetwork();
    this.store.setSetting('baseline', true);
    this.store.audit('Scanned local network', `${hosts.length} addresses`);
  });

  protectedMacs() { return this.store.setting<string[]>('protectedMacs', []); }
  protect(mac: string) { this.store.setSetting('protectedMacs', [...new Set([...this.protectedMacs(), normaliseMac(mac)])]); this.store.audit('Protected a router', mac); }

  /** Checks who really answers at an address before any connection to it. Returns its hardware address. */
  async guard(ip: string, fleetId: string): Promise<string> {
    const d = this.store.fleet().find((x) => x.id === fleetId);
    if (isPrivateIPv4(ip)) await collect.ping(ip);
    const v = await collect.networkInfo(this.protectedMacs());
    return assertInspectable(ip, { neighbours: v.neighbours, gateways: v.gateways, protectedMacs: this.protectedMacs(), spare: d?.spare ?? false, pairedMac: d?.mac });
  }

  async inspectFleet(id: string) {
    const d = this.store.fleet().find((x) => x.id === id);
    if (!d) throw new Error('Unknown device.');
    if (!d.ip) throw new Error('Enter the device\'s IP address first.');
    await this.guard(d.ip, id);
    const [ssh, telnet, http, https] = await Promise.all([22, 23, 80, 443].map((p) => portOpen(d.ip, p)));
    const detected = http ? await identify(`http://${d.ip}`) : undefined;
    this.store.audit('Inspected a device', `${d.name} at ${d.ip}`);
    if (telnet) this.store.notify('critical', `Telnet is open on ${d.name}`, 'Telnet sends passwords unencrypted. Turn it off if the device allows it.');
    const mismatch = detected?.model !== undefined && !MODELS.find((m) => m.id === id)!.match.test(detected.model) && !/openwrt|luci|tomato/i.test(detected.model);
    const ports = { ssh, telnet, http, https };
    this.store.setDetected(id, { ...(detected ?? { method: '', at: Date.now() }), ports, mismatch });
    return { detected, ports, mismatch };
  }

  devices(): LanDevice[] {
    const prot = this.protectedMacs(), n = this.network;
    return this.store.devices().map((d): LanDevice => ({
      mac: d.mac, ip: d.ip, name: d.name ?? undefined, label: d.label ?? undefined, firstSeen: d.first_seen, lastSeen: d.last_seen,
      online: Date.now() - d.last_seen < 10 * 60_000, randomised: (Number.parseInt(d.mac.slice(0, 2), 16) & 2) !== 0,
      role: d.mac === n?.gatewayMac ? 'gateway' : 'device', protected: prot.some((p) => sameRouter(p, d.mac)),
    }));
  }

  async latestOpenWrt() {
    const r = await fetch('https://downloads.openwrt.org/.versions.json', { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`OpenWrt server answered ${r.status}.`);
    const stable = ((await r.json()) as { stable_version?: string }).stable_version;
    if (!stable || !/^[\d.]+$/.test(stable)) throw new Error('OpenWrt returned an unreadable version.');
    return { stable, reviewed: OPENWRT_REVIEWED, newer: stable !== OPENWRT_REVIEWED };
  }

  state() {
    const since = Date.now() - HOUR;
    const own = ownNetworks(this.aps, this.wifi, this.network?.gatewayMac);
    const bands = [...new Set([...this.aps.map((a) => a.band), ...(this.wifi?.band ? [this.wifi.band] : [])])].filter((b) => b === '2.4 GHz' || b === '5 GHz').sort();
    return {
      now: Date.now(), wifi: this.wifi, wifiError: this.wifiError, aps: this.aps, apsAt: this.apsAt, network: this.network, networkError: this.networkError,
      bands: bands.map((b) => analyseBand(b, this.aps, this.wifi, own)), dns: this.dns, rate: this.rate, devices: this.devices(), upnpScanned: this.upnp !== undefined,
      findings: securityFindings({ wifi: this.wifi, aps: this.aps, network: this.network, dns: this.dns, upnpGateways: this.upnp }),
      stability: { gateway: summarise('Router', this.store.pings('gateway', since)), internet: summarise('Internet', this.store.pings('internet', since)) },
      fleet: this.store.fleet().map((d) => { const m = MODELS.find((x) => x.id === d.id)!; return { ...d, managed: this.managed.view(d.id), verdict: verdictFor(d.id, d.revision), revisions: Object.keys(m.revisions), labelHint: m.labelHint }; }),
      notices: this.store.notices(), backups: this.store.backups(), audit: this.store.audits(), protectedMacs: this.protectedMacs(), scanning: this.busy.has('scan'),
      ports: this.ports, internetVia: this.internetVia, onMain: this.onMain, pending: this.managed.pending, changes: this.store.changes(), options: Managed.options, milestones: this.store.milestones(),
      health: { startedAt: this.startedAt, memoryMb: Math.round(process.memoryUsage().rss / 1048576) },
    };
  }
}
export type AppState = ReturnType<Engine['state']>;
