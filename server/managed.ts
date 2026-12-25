import { createHash, randomUUID } from 'node:crypto';
import { activeFilters, FILTERS } from './filters.ts';
import { blockedSites, busyRadio, channelsFor, currentMode, hasCountry, parseSites, SECURITY, lanAddress, MODES, ofType, planChange, RESOLVERS, reviewRouter, UNAVAILABLE_MODES, type Params, type Plan } from './changes.ts';
import { MODELS } from './compat.ts';
import { portOpen } from './inspect.ts';
import { fingerprintOf, openTls, OpenWrtClient, RouterError, type Snapshot } from './openwrt.ts';
import type { Store } from './store.ts';

export const SAFETY_SECONDS = 90;
interface Connection { client: OpenWrtClient; ip: string; snap: Snapshot; at: number; error?: string }
interface StoredPlan { fleetId: string; plan: Plan; basis: string; created: number }
export interface Pending { fleetId: string; title: string; phase: 'applying' | 'waiting' | 'unreachable' | 'reverting' | 'kept' | 'undone' | 'failed'; deadline: number; message: string; address: string; check?: { ok: boolean; text: string } }

const digest = (s: Snapshot) => createHash('sha256').update(JSON.stringify(s.configs)).digest('hex');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Everything that signs in to a router. Passwords and sessions live in memory only. */
export class Managed {
  private conns = new Map<string, Connection>();
  private plans = new Map<string, StoredPlan>();
  /** The session that made the pending change. Only it can confirm. */
  private changer?: OpenWrtClient;
  pending?: Pending;
  private store: Store;
  private identify: (ip: string, fleetId: string) => Promise<string>;
  /** `identify` runs the safety guard for an address and returns its hardware address. */
  constructor(store: Store, identify: (ip: string, fleetId: string) => Promise<string>) { this.store = store; this.identify = identify; }

  private conn(id: string): Connection {
    const c = this.conns.get(id);
    if (!c) throw new RouterError('Connect to this router first.');
    return c;
  }

  async connect(id: string, password: string, allowHttp: boolean) {
    const d = this.store.fleet().find((x) => x.id === id);
    if (!d) throw new RouterError('Unknown device.');
    if (!d.ip) throw new RouterError('Enter the router\'s IP address first.');
    if (!d.spare) throw new RouterError('Tick "This is a spare router" and save before connecting.');
    const mac = await this.identify(d.ip, id);
    let fingerprint: string | undefined;
    if (await portOpen(d.ip, 443, 4000)) {
      const s = await openTls(d.ip, 443); fingerprint = fingerprintOf(s); s.destroy();
      if (d.fingerprint && d.fingerprint !== fingerprint) throw new RouterError('The router\'s certificate changed since it was paired. If you reset or reinstalled it, forget the pairing and connect again.');
    } else if (d.fingerprint) throw new RouterError('This router used an encrypted connection before and does not now. Nothing was sent.');
    else if (!allowHttp) throw new RouterError('This router offers no encrypted connection. If it is plugged straight into this PC, tick "Allow unencrypted" and try again.');
    const client = new OpenWrtClient(d.ip, fingerprint);
    await client.login(password);
    const snap = await client.snapshot(), model = MODELS.find((m) => m.id === id)!;
    if (!model.match.test(`${snap.board.model} ${snap.board.boardName}`)) { await client.logout(); throw new RouterError(`This router says it is "${snap.board.model}", not ${model.name}. Pick the right entry.`); }
    this.store.pair(id, mac, fingerprint);
    this.store.audit('Connected to a router', `${d.name} at ${d.ip}${fingerprint ? '' : ', unencrypted'}`);
    this.conns.set(id, { client, ip: d.ip, snap, at: Date.now() });
  }
  async disconnect(id: string) { const c = this.conns.get(id); this.conns.delete(id); await c?.client.logout().catch(() => undefined); }

  async refresh(id: string) {
    const c = this.conn(id);
    try { c.snap = await c.client.snapshot(); c.at = Date.now(); c.error = undefined; }
    catch (e) { c.error = (e as Error).message; if (/session ended|permission denied/i.test(c.error)) this.conns.delete(id); }
  }
  async refreshAll() { if (!this.busy()) await Promise.all([...this.conns.keys()].map((id) => this.refresh(id))); }
  busy = () => this.pending !== undefined && ['applying', 'waiting', 'unreachable', 'reverting'].includes(this.pending.phase);

  async plan(id: string, kind: string, params: Params) {
    if (this.busy()) throw new RouterError('Finish the current change first.');
    const c = this.conn(id);
    c.snap = await c.client.snapshot();
    const plan = planChange(kind, params, c.snap, c.ip), planId = randomUUID();
    for (const [k, v] of this.plans) if (Date.now() - v.created > 600_000) this.plans.delete(k);
    this.plans.set(planId, { fleetId: id, plan, basis: digest(c.snap), created: Date.now() });
    return { planId, title: plan.title, explain: plan.explain, diff: plan.diff, warnings: plan.warnings, seconds: SAFETY_SECONDS };
  }

  /** Applies a reviewed plan. Resolves once the router has accepted it; verification continues in the background. */
  async apply(planId: string, seconds = SAFETY_SECONDS) {
    const p = this.plans.get(planId);
    this.plans.delete(planId);
    if (!p || Date.now() - p.created > 600_000) throw new RouterError('This preview has expired. Review the change again.');
    if (this.busy()) throw new RouterError('Finish the current change first.');
    const c = this.conn(p.fleetId), d = this.store.fleet().find((x) => x.id === p.fleetId)!;
    const pending: Pending = { fleetId: p.fleetId, title: p.plan.title, phase: 'applying', deadline: 0, message: 'Saving a backup of the router\'s settings', address: p.plan.newAddress ?? c.ip };
    this.pending = pending;
    try {
      await this.identify(c.ip, p.fleetId);
      const now = await c.client.snapshot();
      if (digest(now) !== p.basis) throw new RouterError('The router\'s settings changed since you reviewed this. Review it again.');
      const data = await c.client.backup();
      this.store.addBackup({ fleet_id: p.fleetId, revision: d.revision || now.board.boardName, firmware: now.board.release, filename: `before-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}.tar.gz`, size: data.length, sha256: createHash('sha256').update(data).digest('hex'), note: `Automatic, before: ${p.plan.title}` }, data);
      pending.message = 'Sending the change';
      this.changer = await c.client.fork();
      await this.changer.stage(p.plan.ops);
      await this.changer.applyWithRollback(seconds);
      pending.deadline = Date.now() + seconds * 1000;
      this.store.recordChange(p.fleetId, p.plan.title, p.plan.diff, 'applied');
      void this.watch(pending, c, p.basis, p.plan);
    } catch (e) {
      pending.phase = 'failed'; pending.message = (e as Error).message;
      this.store.audit('Change failed', `${p.plan.title}: ${pending.message}`);
      await this.endChange();
      throw e;
    }
  }

  /** Waits for the router to answer at its expected address, then for the owner's decision or the router's own timer. */
  private async watch(p: Pending, c: Connection, basis: string, plan: Plan) {
    const target = c.client.at(p.address);
    p.message = 'Waiting for the router to answer';
    await sleep(3000);
    while (p.phase === 'applying' && Date.now() < p.deadline - 5000) {
      try {
        if (p.address !== c.ip) await this.identify(p.address, p.fleetId);
        await target.board();
        p.phase = 'waiting'; p.message = 'The router still answers. Keep this change?';
        this.syncAddOns(target, plan);
        if (plan.onAir?.length) { p.check = { ok: false, text: 'Checking the Wi-Fi. Wait for the result before you decide.' }; void this.checkAir(p, target, plan); }
      } catch { await sleep(2000); }
    }
    if (p.phase === 'applying') { p.phase = 'unreachable'; p.message = 'The router did not answer. It is undoing the change by itself.'; }
    while (this.isOpen(p) && Date.now() < p.deadline + 4000) await sleep(500);
    if (!this.isOpen(p)) return;
    // Not kept: the router should have reverted. That is only reported once its settings match the earlier ones.
    let answered = false;
    for (let i = 0; i < 45; i++) {
      try {
        c.snap = await c.client.snapshot(); c.at = Date.now(); c.error = undefined; answered = true;
        if (digest(c.snap) === basis) { this.syncAddOns(c.client, plan); this.finish(p, 'undone', 'The router restored its previous settings.'); return; }
      } catch { /* still restarting its network */ }
      await sleep(2000);
    }
    this.finish(p, 'failed', answered ? 'The router answers, but its settings do not match the earlier ones. Check it, or restore the automatic backup in the router\'s own page.' : `The router has not answered at ${c.ip} since the safety time ended. Check its power and cable, then connect again.`);
  }
  private syncing = new Map<string, { again: boolean }>();
  /**
   * Makes an add-on load its current settings. They do not notice changes by themselves, and they silently ignore
   * a restart while still loading lists, so this waits its turn and runs once more if settings changed meanwhile.
   */
  private syncAddOn(client: OpenWrtClient, name: 'adblock' | 'banip', action = 'restart'): void {
    const key = `${client.host}/${name}`, running = this.syncing.get(key);
    if (running) { running.again = true; return; }
    const state = { again: true };
    this.syncing.set(key, state);
    void (async () => {
      try {
        const idle = async () => { for (let i = 0; i < 100 && /processing/.test(await client.addOnStatus(name)); i++) await sleep(3000); };
        for (let tries = 0; state.again; ) {
          state.again = false;
          await idle();
          await client.exec(`/etc/init.d/${name}`, [action]);
          await sleep(4000);
          await idle();
          // A list server can be briefly unreachable. Without this, a filter would look on while blocking nothing.
          if (name === 'adblock' && !state.again && tries < 3 && (await client.missingLists()).length) { tries++; await sleep(10_000); state.again = true; }
        }
      } catch (e) { this.store.audit('An add-on did not load its settings', `${name}: ${(e as Error).message}`); }
      finally { this.syncing.delete(key); }
    })();
  }
  private syncAddOns(client: OpenWrtClient, plan: Plan) { for (const name of ['adblock', 'banip'] as const) if (plan.ops.some((o) => o.config === name)) this.syncAddOn(client, name); }

  /** A saved Wi-Fi setting proves nothing. This looks at whether the network is really on air, or the other network really joined. */
  private async checkAir(p: Pending, client: OpenWrtClient, plan: Plan) {
    let text = '';
    while (p.phase === 'waiting') {
      try {
        const air = await client.air(), live = plan.onAir!.every((id) => air.some((a) => a.section === id && a.live));
        if (!plan.uplink) { if (live) { p.check = { ok: true, text: 'Checked: the Wi-Fi network is on air.' }; return; } text = 'The Wi-Fi network is not on air yet. If this stays, let it undo and choose WPA2 only.'; }
        else {
          const s = await client.snapshot(), up = s.interfaces.find((i) => i.name === 'rdwwan' && i.up && i.addresses.length > 0), lan = lanAddress(s).split('.').slice(0, 3).join('.');
          if (up?.addresses[0]!.startsWith(`${lan}.`)) { p.check = { ok: false, text: `Both networks use ${lan}.x. Let it undo, then choose another address for this router.` }; return; }
          if (up && plan.ops.some((o) => o.op === 'add' && o.name === 'rdrelay') && !s.relayRunning) text = 'Joined. Waiting for the relay to start.';
          else if (up) { p.check = { ok: true, text: `Checked: joined the other network and got ${up.addresses[0]}.` }; return; }
          else text = live ? 'Joined, but no address yet. Check the password if this stays.' : 'Not joined yet. Check the name, password and distance.';
        }
      } catch { text = 'Waiting for the router\'s Wi-Fi.'; }
      if (p.phase === 'waiting') p.check = { ok: false, text };
      await sleep(2500);
    }
  }
  private isOpen = (p: Pending) => p.phase === 'waiting' || p.phase === 'unreachable' || p.phase === 'reverting';
  private async endChange() { const s = this.changer; this.changer = undefined; await s?.logout().catch(() => undefined); }
  private finish(p: Pending, phase: Pending['phase'], message: string) {
    p.phase = phase; p.message = message;
    void this.endChange();
    this.store.finishChange(p.fleetId, phase);
    this.store.audit(phase === 'kept' ? 'Kept a change' : phase === 'undone' ? 'Undid a change' : 'Change failed', p.title);
  }

  async keep() {
    const p = this.pending;
    if (p?.phase !== 'waiting') throw new RouterError('There is no change waiting for you.');
    if (!this.changer) throw new RouterError('This change can no longer be kept.');
    const c = this.conn(p.fleetId);
    await this.changer.at(p.address).confirm();
    this.finish(p, 'kept', 'The change is saved on the router.');
    if (p.address !== c.ip) { c.client = c.client.at(p.address); c.ip = p.address; this.store.moveFleet(p.fleetId, p.address); }
    await this.refresh(p.fleetId);
  }
  /** OpenWrt does not let a web session trigger the rollback early, so declining means letting its timer run out. */
  undo() {
    const p = this.pending;
    if (p?.phase !== 'waiting') throw new RouterError('There is no change waiting for you.');
    p.phase = 'reverting'; p.message = 'Not kept. The router restores its previous settings when the countdown ends.';
  }

  /** Takes effect at once and cannot be undone by the timer, because OpenWrt has no rollback for passwords. */
  async setPassword(id: string, password: string) {
    if (this.busy()) throw new RouterError('Finish the current change first.');
    if (!/^[\x20-\x7e]{10,128}$/.test(password)) throw new RouterError('Use 10 to 128 plain characters.');
    const c = this.conn(id);
    await this.identify(c.ip, id);
    await c.client.setPassword(password);
    this.store.audit('Changed a router password', this.store.fleet().find((x) => x.id === id)?.name);
    await this.refresh(id);
  }
  async scanWifi(id: string, radio: string) {
    const c = this.conn(id);
    if (c.snap.configs.wireless?.[radio]?.['.type'] !== 'wifi-device') throw new RouterError('Unknown radio.');
    return c.client.scan(radio);
  }
  reloadFilters(id: string) { this.syncAddOn(this.conn(id).client, 'adblock'); }
  allowed = async (id: string) => (await this.conn(id).client.readFile('/etc/adblock/adblock.allowlist')).split('\n').map((x) => x.replace(/#.*/, '').trim()).filter(Boolean);
  async setAllowed(id: string, text: string) {
    const names = parseSites(text), c = this.conn(id);
    if (!c.snap.configs.adblock) throw new RouterError('The adblock package is not installed on this router.');
    await this.identify(c.ip, id);
    await c.client.writeFile('/etc/adblock/adblock.allowlist', names.map((n) => `${n}\n`).join(''));
    this.syncAddOn(c.client, 'adblock');
    this.store.audit('Changed allowed sites', names.join(', '));
  }

  /** What the browser may see. Wi-Fi passwords and VPN keys never leave this process. */
  view(id: string) {
    const c = this.conns.get(id);
    if (!c) return undefined;
    const s = c.snap, ad = ofType(s.configs.adblock, 'adblock')[0]?.[1], ban = ofType(s.configs.banip, 'banip')[0]?.[1], arr = (v: unknown) => (Array.isArray(v) ? v as string[] : typeof v === 'string' ? v.split(' ') : []), w = s.configs.wireless, dns = ofType(s.configs.dhcp, 'dnsmasq')[0]?.[1], servers = Array.isArray(dns?.server) ? dns.server : [];
    const on = (v: unknown) => v !== '1' && v !== true;
    return {
      at: c.at, error: c.error, ip: c.ip, encrypted: c.client.fingerprint !== undefined, board: s.board, system: s.system, interfaces: s.interfaces, leases: s.leases,
      lan: s.configs.network?.lan ? lanAddress(s) : '', mode: currentMode(s), review: reviewRouter(s), wireguard: s.protocols.includes('wireguard'),
      dnsFilter: Object.entries(RESOLVERS).find(([, r]) => r.servers.every((x) => servers.includes(x)))?.[0] ?? (servers.length ? 'custom' : 'off'),
      radios: ofType(w, 'wifi-device').map(([section, r]) => ({ section, band: String(r.band ?? ''), channel: String(r.channel ?? 'auto'), country: hasCountry(r) ? String(r.country) : '', enabled: on(r.disabled), channels: channelsFor(s, section), joined: busyRadio(s) === section ? String(w?.rd_uplink?.ssid ?? '') : undefined })),
      networks: ofType(w, 'wifi-iface').map(([section, i]) => ({ section, radio: String(i.device), ssid: String(i.ssid ?? ''), encryption: String(i.encryption ?? 'none'), hasKey: Boolean(i.key), enabled: on(i.disabled), uplink: i.mode === 'sta', ...s.air.find((a) => a.section === section) })),
      filter: ad ? { on: ad.adb_enabled === '1', active: activeFilters(arr(ad.adb_feed), arr(ad.adb_hag_feed)), safeSearch: ad.adb_safesearch === '1', force: ad.adb_nftforce === '1', ...s.filter, missing: ad.adb_enabled === '1' && s.filter?.status === 'enabled' ? arr(ad.adb_feed).filter((x) => !s.filter!.loaded.includes(x)) : [] } : undefined,
      shield: ban ? { on: ban.ban_enabled === '1', ...s.shield } : undefined, blocked: blockedSites(s), relay: s.protocols.includes('relay'), noPassword: s.emptyPassword,
      guest: s.configs.network?.rdguest !== undefined, vpn: s.configs.network?.rdvpn ? { up: s.interfaces.some((i) => i.name === 'rdvpn' && i.up) } : undefined,
    };
  }
  static options = { filters: FILTERS.map(({ id, label, about, source, group }) => ({ id, label, about, source, group })), security: SECURITY, resolvers: Object.entries(RESOLVERS).map(([id, r]) => ({ id, label: r.label })), modes: Object.entries(MODES).map(([id, m]) => ({ id, ...m })), unavailableModes: UNAVAILABLE_MODES };
}
