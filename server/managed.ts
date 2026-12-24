import { createHash, randomUUID } from 'node:crypto';
import { currentMode, hasCountry, lanAddress, MODES, ofType, planChange, RESOLVERS, reviewRouter, UNAVAILABLE_MODES, type Params, type Plan } from './changes.ts';
import { MODELS } from './compat.ts';
import { portOpen } from './inspect.ts';
import { fingerprintOf, openTls, OpenWrtClient, RouterError, type Snapshot } from './openwrt.ts';
import type { Store } from './store.ts';

export const SAFETY_SECONDS = 90;
interface Connection { client: OpenWrtClient; ip: string; snap: Snapshot; at: number; error?: string }
interface StoredPlan { fleetId: string; plan: Plan; basis: string; created: number }
export interface Pending { fleetId: string; title: string; phase: 'applying' | 'waiting' | 'unreachable' | 'reverting' | 'kept' | 'undone' | 'failed'; deadline: number; message: string; address: string }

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
      void this.watch(pending, c, p.basis);
    } catch (e) {
      pending.phase = 'failed'; pending.message = (e as Error).message;
      this.store.audit('Change failed', `${p.plan.title}: ${pending.message}`);
      await this.endChange();
      throw e;
    }
  }

  /** Waits for the router to answer at its expected address, then for the owner's decision or the router's own timer. */
  private async watch(p: Pending, c: Connection, basis: string) {
    const target = c.client.at(p.address);
    p.message = 'Waiting for the router to answer';
    await sleep(3000);
    while (p.phase === 'applying' && Date.now() < p.deadline - 5000) {
      try {
        if (p.address !== c.ip) await this.identify(p.address, p.fleetId);
        await target.board();
        p.phase = 'waiting'; p.message = 'The router still answers. Keep this change?';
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
        if (digest(c.snap) === basis) { this.finish(p, 'undone', 'The router restored its previous settings.'); return; }
      } catch { /* still restarting its network */ }
      await sleep(2000);
    }
    this.finish(p, 'failed', answered ? 'The router answers, but its settings do not match the earlier ones. Check it, or restore the automatic backup in the router\'s own page.' : `The router has not answered at ${c.ip} since the safety time ended. Check its power and cable, then connect again.`);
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

  /** What the browser may see. Wi-Fi passwords and VPN keys never leave this process. */
  view(id: string) {
    const c = this.conns.get(id);
    if (!c) return undefined;
    const s = c.snap, w = s.configs.wireless, dns = ofType(s.configs.dhcp, 'dnsmasq')[0]?.[1], servers = Array.isArray(dns?.server) ? dns.server : [];
    const on = (v: unknown) => v !== '1' && v !== true;
    return {
      at: c.at, error: c.error, ip: c.ip, encrypted: c.client.fingerprint !== undefined, board: s.board, system: s.system, interfaces: s.interfaces, leases: s.leases,
      lan: s.configs.network?.lan ? lanAddress(s) : '', mode: currentMode(s), review: reviewRouter(s), wireguard: s.protocols.includes('wireguard'),
      dnsFilter: Object.entries(RESOLVERS).find(([, r]) => r.servers.every((x) => servers.includes(x)))?.[0] ?? (servers.length ? 'custom' : 'off'),
      radios: ofType(w, 'wifi-device').map(([section, r]) => ({ section, band: String(r.band ?? ''), channel: String(r.channel ?? 'auto'), country: hasCountry(r) ? String(r.country) : '', enabled: on(r.disabled) })),
      networks: ofType(w, 'wifi-iface').map(([section, i]) => ({ section, radio: String(i.device), ssid: String(i.ssid ?? ''), encryption: String(i.encryption ?? 'none'), hasKey: Boolean(i.key), enabled: on(i.disabled) })),
      guest: s.configs.network?.rdguest !== undefined, vpn: s.configs.network?.rdvpn ? { up: s.interfaces.some((i) => i.name === 'rdvpn' && i.up) } : undefined,
    };
  }
  static options = { resolvers: Object.entries(RESOLVERS).map(([id, r]) => ({ id, label: r.label })), modes: Object.entries(MODES).map(([id, m]) => ({ id, ...m })), unavailableModes: UNAVAILABLE_MODES };
}
