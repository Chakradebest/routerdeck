import * as collect from './collect.ts';
import { analyseBand, ownNetworks } from './analysis/channels.ts';
import { securityFindings } from './analysis/security.ts';
import { summarise } from './analysis/stability.ts';
import { imagesFor, isThisNetgear, known, modelCount, saveImage } from './images.ts';
import { catalogInfo, guessModel, modelInfo, OPENWRT_REVIEWED } from './catalog.ts';
import { run } from './platform/exec.ts';
import { system } from './platform/index.ts';
import { describeUpnp, identify, portOpen } from './inspect.ts';
import { assertInspectable, isPrivateIPv4, normaliseMac, sameRouter, whereIsSpare } from './safety.ts';
import { Linksys } from './linksys.ts';
import { Managed } from './managed.ts';
import type { Store } from './store.ts';
import { Firmware, type ImageKind } from './firmware.ts';
import { DOORS, scanDoors, type ScanResult } from './scan.ts';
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
  private store: Store; readonly startedAt = Date.now(); readonly managed: Managed; readonly linksys: Linksys; readonly firmware: Firmware; doorScan?: { done: number; total: number };
  constructor(store: Store, dataDir = '.', bundleDir?: string) { this.store = store; this.firmware = new Firmware(dataDir, bundleDir); this.managed = new Managed(store, (ip, id) => this.guard(ip, id)); this.linksys = new Linksys(store, (ip, id) => this.guard(ip, id)); }

  start() {
    this.firmware.checkNpcap();
    void this.refreshNetwork().then(() => { void this.samplePing(); void this.refreshDns(); });
    void this.refreshWifi();
    const every = (ms: number, f: () => Promise<unknown>) => this.timers.push(setInterval(() => { void f().catch((e) => console.error(e)); }, ms));
    every(10_000, () => this.samplePing());
    every(30_000, () => this.refreshNetwork());
    every(60_000, () => this.refreshWifi());
    every(20_000, () => this.managed.refreshAll());
    every(60_000, () => this.linksys.refreshAll());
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
    const mac = await this.guard(d.ip, id);
    const [ssh, telnet, http, https] = await Promise.all([22, 23, 80, 443].map((p) => portOpen(d.ip, p)));
    const detected = http ? await identify(`http://${d.ip}`) : undefined;
    if (detected?.model === 'R8000' && d.spare) this.store.setSetting('r8000Mac', mac);
    this.store.audit('Inspected a device', `${d.name} at ${d.ip}`);
    if (telnet) this.store.notify('critical', `Telnet is open on ${d.name}`, 'Telnet sends passwords unencrypted. Turn it off if the device allows it.');
    const mismatch = detected?.model !== undefined && !modelInfo(d.model)!.matches(detected.model) && !/openwrt|luci|tomato/i.test(detected.model);
    const ports = { ssh, telnet, http, https };
    this.store.setDetected(id, { ...(detected ?? { method: '', at: Date.now() }), ports, mismatch });
    return { detected, ports, mismatch };
  }

  /** Looks for risky services on home devices. Protected routers are never included. */
  async checkDoors() {
    if (this.doorScan) throw new Error('A check is already running.');
    const all = this.devices().filter((d) => d.online), targets = all.filter((d) => !d.protected && d.role === 'device').map(({ mac, ip }) => ({ mac, ip }));
    if (!targets.length) throw new Error('Scan your network on the Devices page first.');
    this.doorScan = { done: 0, total: targets.length };
    try {
      const devices = await scanDoors(targets, (done) => { if (this.doorScan) this.doorScan.done = done; });
      this.store.setSetting('doors', { at: Date.now(), devices, skipped: all.length - targets.length } satisfies ScanResult);
      this.store.audit('Checked devices for open services', `${devices.length} devices`);
    } finally { this.doorScan = undefined; }
  }

  private r8000 = () => this.store.fleet().find((f) => f.model === 'r8000');
  /** Looks for a router on the cable and asks it who it is. Changes nothing on it. */
  async discover() {
    const v = await collect.networkInfo(this.protectedMacs()), port = v.ports.find((p) => p.connected);
    this.ports = v.ports; this.internetVia = v.internetVia; this.onMain = v.onMain;
    const where = whereIsSpare(port, v.info, this.protectedMacs());
    if ('reason' in where) return { found: false as const, reason: where.reason };
    const ip = where.ip;
    // The owner states in the setup that this is a spare router. Protected routers are still refused.
    const mac = assertInspectable(ip, { neighbours: v.neighbours, gateways: v.gateways, protectedMacs: this.protectedMacs(), spare: true });
    let detected = (await portOpen(ip, 80)) ? await identify(`http://${ip}`) : undefined;
    if (!detected) for (const h of await collect.ssdpSearch(2500, where.address)) if (h.ip === ip) { const d = await describeUpnp(ip, h.location); if (d) { detected = { ...d, at: Date.now() }; break; } }
    const openwrt = /openwrt|luci/i.test(detected?.model ?? ''), known = this.store.fleet().find((f) => f.mac === mac || (f.ip === ip && detected?.model && modelInfo(f.model)!.guided && modelInfo(f.model)!.matches(detected.model)));
    return { found: true as const, ip, mac, over: where.over, detected, openwrt, existing: known?.id, suggestion: detected?.model ? guessModel(detected.model) : undefined };
  }
  /** Keeps this computer's internet on Wi-Fi while a cable goes to a router without internet. */
  async preferWifi() {
    if (system.name === 'macos') throw new Error('Open System Settings > Network, choose Set Service Order from the menu, and drag Wi-Fi above Ethernet.');
    const port = this.ports.find((p) => p.connected) ?? this.ports[0];
    if (!port) throw new Error('No wired network port was found.');
    if (system.name === 'linux') {
      const name = (await run('nmcli', ['-g', 'GENERAL.CONNECTION', 'device', 'show', port.name]).catch(() => undefined))?.stdout.trim();
      if (!name) throw new Error('Connect the cable to the router first, and wait a few seconds.');
      // The cable stays usable for the router, but is never chosen for the internet while Wi-Fi is there.
      const done = await run('nmcli', ['connection', 'modify', 'id', name, 'ipv4.route-metric', '5000', 'ipv6.route-metric', '5000'], 120_000).catch(() => ({ code: 1 }));
      if (done.code === 0) await run('nmcli', ['device', 'reapply', port.name], 60_000).catch(() => undefined);
      await this.refreshNetwork();
      if (done.code !== 0) throw new Error('The system did not allow the change. Try again and type your password if asked.');
      this.store.audit('Kept the internet on Wi-Fi', port.name);
      return;
    }
    const inner = `Set-NetIPInterface -InterfaceAlias ''${port.name.replaceAll("'", "''''")}'' -InterfaceMetric 500`;
    const { code } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile -Command "${inner}"'`], 120_000).catch(() => ({ code: 1 }));
    await this.refreshNetwork();
    if (code !== 0 || (this.ports.find((p) => p.name === port.name)?.metric ?? 0) < 200) throw new Error('Windows did not allow the change. Press the button again and choose Yes.');
    this.store.audit('Kept the internet on Wi-Fi', port.name);
  }

  firmwareChecks() { this.firmware.checkNpcap(); return this.firmware.checks(this.r8000(), this.ports, this.internetVia, this.store.setting<string | undefined>('r8000Mac', undefined)); }
  async flash(kind: ImageKind, confirm: string) {
    if (confirm !== 'INSTALL R8000') throw new Error('Type INSTALL R8000 to confirm.');
    this.firmware.checkNpcap(); await this.refreshNetwork();
    if (this.managed.busy()) throw new Error('Finish the current change first.');
    const failed = this.firmwareChecks().filter((c) => !c.ok && (c.recovery || kind === 'openwrt'));
    if (failed.length) throw new Error(`Not ready: ${failed.map((f) => f.label).join('; ')}.`);
    const mac = this.store.setting<string>('r8000Mac', '');
    if (this.protectedMacs().some((p) => sameRouter(p, mac))) throw new Error('This is a protected router.');
    const port = this.ports.find((p) => p.connected) ?? this.ports[0];
    if (!port) throw new Error('This PC has no wired network port.');
    this.store.audit('Started a firmware installation', kind);
    await this.firmware.flash(kind, mac, port.name);
  }
  /** The router on the cable, for a model that installs automatically. Forgotten after an hour, so a swapped router is noticed. */
  private target?: { id: string; mac: string; ip: string; port: string; at: number };
  /** Looks at the router on the cable. Only a Netgear that names exactly this model is accepted for an automatic installation. */
  async checkTarget(id: string) {
    this.target = undefined;
    const k = known(id), r = await this.discover();
    if (!r.found) return { found: false as const, reason: r.reason };
    const said = r.detected?.model ?? '', auto = k.how === 'auto' && r.over === 'cable' && r.detected?.method === 'Netgear currentsetting.htm' && isThisNetgear(id, said), port = this.ports.find((p) => p.connected);
    if (auto && port) this.target = { id, mac: r.mac, ip: r.ip, port: port.name, at: Date.now() };
    return { found: true as const, ip: r.ip, said, openwrt: r.openwrt, match: auto };
  }
  async installModel(id: string, confirm: string) {
    const k = known(id), t = this.target;
    if (k.how !== 'auto' || k.wifi !== 'good') throw new Error('This model cannot be installed automatically.');
    if (!this.firmware.possible) throw new Error('Installing firmware works from Windows and Linux only.');
    if (confirm !== 'INSTALL') throw new Error('Type INSTALL to confirm.');
    if (t?.id !== id || Date.now() - t.at > 3_600_000) throw new Error('Let the app check the router on the cable first.');
    this.firmware.checkNpcap(); await this.refreshNetwork();
    if (!this.firmware.npcap) throw new Error('Install the free Npcap driver from npcap.com first, and leave "WinPcap API-compatible Mode" ticked.');
    if (this.managed.busy()) throw new Error('Finish the current change first.');
    if (this.internetVia === undefined || this.internetVia === t.port) throw new Error('This computer\'s internet uses that cable. Join your home Wi-Fi first.');
    if (await this.guardTarget(t.ip) !== t.mac) throw new Error('Another router is on the cable now. Let the app check it again.');
    const image = (await imagesFor(id)).images.find((i) => i.use === 'first');
    if (!image) throw new Error('OpenWrt has no file for a first installation on this model.');
    await this.firmware.prepareTool();
    const path = await saveImage(id, image.name, this.firmware.dir);
    this.store.audit('Started a firmware installation', k.name);
    await this.firmware.send('openwrt', { path, sha: image.sha }, t.mac, t.port, id);
  }
  private async guardTarget(ip: string) {
    await collect.ping(ip);
    const v = await collect.networkInfo(this.protectedMacs());
    return assertInspectable(ip, { neighbours: v.neighbours, gateways: v.gateways, protectedMacs: this.protectedMacs(), spare: true });
  }

  /** After an installation the router starts fresh, at OpenWrt's or Netgear's default address. */
  finishFlash() {
    const j = this.firmware.job;
    if (j?.phase !== 'done') throw new Error('No finished installation.');
    if (j.model) { this.store.audit('Installed firmware', known(j.model).name); this.firmware.job = undefined; this.target = undefined; return; }
    const id = this.r8000()?.id;
    if (id) { this.store.moveFleet(id, '192.168.1.1'); this.store.pair(id); this.store.setDetected(id, undefined); }
    this.store.audit('Installed firmware', j.kind); this.firmware.job = undefined;
  }

  /** Stops suggesting a device that the user does not want on the list. */
  hideSuggestion(mac: string) { this.store.setSetting('notmine', [...new Set([...this.store.setting<string[]>('notmine', []), mac])].slice(-200)); }

  /** Equipment that gives itself away by its network name, such as "RE305", and is not on the list yet. */
  suggestions(): { ip: string; mac: string; model: string; name: string }[] {
    const fleet = this.store.fleet(), hidden = this.store.setting<string[]>('notmine', []);
    return this.devices().filter((d) => d.role === 'device' && !d.protected && d.name && !hidden.includes(d.mac)).flatMap((d) => {
      const model = guessModel(d.name!);
      return model && !fleet.some((f) => f.ip === d.ip || f.model === model) ? [{ ip: d.ip, mac: d.mac, model, name: modelInfo(model)!.name }] : [];
    }).slice(0, 5);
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
      fleet: this.store.fleet().map((d) => { const m = modelInfo(d.model)!; return { ...d, managed: this.managed.view(d.id), linksys: this.linksys.view(d.id), verdict: m.verdict(d.revision), revisions: m.revisions, labelHint: m.labelHint, guided: m.guided, kind: m.kind, control: m.managed, brand: m.brand }; }),
      suggestions: this.suggestions(),
      notices: this.store.notices(), backups: this.store.backups(), audit: this.store.audits(), protectedMacs: this.protectedMacs(), scanning: this.busy.has('scan'),
      ports: this.ports, internetVia: this.internetVia, onMain: this.onMain, pending: this.managed.pending, changes: this.store.changes(), options: Managed.options, milestones: this.store.milestones(), firmware: { ...this.firmware.state(), checks: this.firmwareChecks() },
      doors: { list: DOORS, running: this.doorScan, result: this.store.setting<ScanResult | undefined>('doors', undefined) },
      system: system.name, catalog: { ...catalogInfo, files: modelCount }, health: { startedAt: this.startedAt, memoryMb: Math.round(process.memoryUsage().rss / 1048576) },
    };
  }
}
export type AppState = ReturnType<Engine['state']>;
