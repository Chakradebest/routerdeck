import { modelInfo } from './catalog.ts';
import { RouterError } from './openwrt.ts';
import type { Store } from './store.ts';

/** Controls Linksys routers that keep their own firmware, through the interface their own web page uses (JNAP). */
type Json = Record<string, unknown>;
interface RadioSettings extends Json { isEnabled: boolean; ssid: string; channel: number; channelWidth: string; security: string; wpaPersonalSettings?: { passphrase: string } }
export interface Radio { radioID: string; band: string; supportedSecurityTypes?: string[]; supportedChannelsForChannelWidths?: { channelWidth: string; channels: number[] }[]; settings: RadioSettings }
interface GuestRadio extends Json { radioID: string; isEnabled: boolean; guestSSID: string; guestPassword?: string; guestWPAPassphrase?: string }
interface Guest { isGuestNetworkEnabled: boolean; radios: GuestRadio[]; maxSimultaneousGuests?: number }
export interface Snap { deviceName?: string; model: string; hardware: string; firmware: string; services: string[]; radios: Radio[]; guest?: Guest; lan?: Json; wan?: Json; devices: { name: string; ip: string; mac: string }[] }
interface Task { title: string; steps: { action: string; body: unknown }[]; check: (s: Snap) => boolean }
export interface Plan extends Task { undo?: Task }
/** One way of talking to a router. Newer models use JNAP, older ones HNAP. */
export interface Protocol {
  can: { guest: boolean; extend: boolean };
  model(ip: string): Promise<string>;
  read(ip: string, password: string): Promise<Snap>;
  plan(s: Snap, c: Change): Plan;
  send(ip: string, action: string, body: unknown, password: string): Promise<void>;
  /** Rejects while the router is still busy with an earlier step. */
  ready(ip: string, password: string): Promise<void>;
  setPassword(ip: string, password: string, next: string, s: Snap): Promise<void>;
}
interface Conn { talk: Protocol; ip: string; password: string; snap: Snap; at: number; error?: string; undo?: Task & { at: number } }
export type Change = { kind: 'wifi'; radio: string; on: boolean; ssid: string; password: string; security: string; channel: number } | { kind: 'guest'; on: boolean; ssid: string; password: string } | { kind: 'extend'; ip: string } | { kind: 'restart' } | { kind: 'restore' };

const SPACE = 'http://linksys.com/jnap/';
/** Types that this app offers. Older ones are shown when in use, but never newly chosen. */
export const SAFE_SECURITY: Record<string, string> = { 'WPA2-Personal': 'WPA2', 'WPA2-PSK': 'WPA2', 'WPA2/WPA3-Mixed-Personal': 'WPA2 and WPA3', 'WPA3-Personal': 'WPA3' };
export class Unsupported extends RouterError {}
export class Silent extends RouterError {}

export async function jnap(ip: string, action: string, body: unknown = {}, password?: string, timeoutMs = 10_000): Promise<Json> {
  const headers: Record<string, string> = { 'content-type': 'application/json; charset=UTF-8', 'x-jnap-action': SPACE + action };
  if (password !== undefined) headers['x-jnap-authorization'] = `Basic ${Buffer.from(`admin:${password}`).toString('base64')}`;
  let r: { result?: string; output?: Json; error?: string };
  try {
    const res = await fetch(`http://${ip}/JNAP/`, { method: 'POST', headers, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 404) throw new Unsupported('This router does not have the Linksys control interface.');
    r = JSON.parse(await res.text()) as typeof r;
  } catch (e) { if (e instanceof RouterError) throw e; throw new Silent('The router did not answer. Check the cable or its Wi-Fi.'); }
  if (r.result === 'OK') return r.output ?? {};
  if (r.result === '_ErrorUnauthorized') throw new RouterError('The router did not accept this password.');
  if (r.result === '_ErrorUnknownAction') throw new Unsupported('This router\'s firmware does not have this function.');
  throw new RouterError(`The router refused the change (${/^\w{1,60}$/.test(r.result ?? '') ? r.result : 'unknown reason'}). Nothing else was sent.`);
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
async function read(ip: string, password: string): Promise<Snap> {
  const optional = (action: string, body = {}) => jnap(ip, action, body, password).catch((e: Error) => { if (e instanceof Unsupported) return undefined; throw e; });
  // One after another: the small processors in these routers answer badly to many questions at once.
  const info = await jnap(ip, 'core/GetDeviceInfo'), radio = await jnap(ip, 'wirelessap/GetRadioInfo', {}, password);
  const guest = await optional('guestnetwork/GetGuestRadioSettings'), lan = await optional('router/GetLANSettings'), wan = await optional('router/GetWANStatus'), list = await optional('devicelist/GetDevices', { sinceRevision: 0 });
  const devices = (Array.isArray(list?.devices) ? list.devices as Json[] : []).flatMap((d) => (Array.isArray(d.connections) ? d.connections as Json[] : []).map((c) => ({ name: str(d.friendlyName) || str((d.model as Json | undefined)?.description), ip: str(c.ipAddress), mac: str(c.macAddress).toLowerCase() }))).filter((d) => d.ip);
  return { model: str(info.modelNumber), hardware: str(info.hardwareVersion), firmware: str(info.firmwareVersion), services: Array.isArray(info.services) ? info.services.map(String) : [], radios: Array.isArray(radio.radios) ? radio.radios as Radio[] : [], guest: Array.isArray(guest?.radios) ? guest as unknown as Guest : undefined, lan, wan, devices };
}

export function checkName(ssid: string) { if (!ssid.trim() || Buffer.byteLength(ssid) > 32 || /[\x00-\x1f]/.test(ssid)) throw new RouterError('Use a Wi-Fi name of 1 to 32 characters.'); }
export const checkKey = (key: string) => { if (!/^[\x20-\x7e]{12,63}$/.test(key)) throw new RouterError('Use a Wi-Fi password of 12 to 63 plain characters.'); };
export const channelsOf = (r: Radio) => [...new Set((r.supportedChannelsForChannelWidths ?? []).filter((w) => w.channelWidth === r.settings.channelWidth || w.channelWidth === 'Auto').flatMap((w) => w.channels))].filter((c) => c > 0).sort((a, b) => a - b);

/** Works out what to send. Everything the user did not touch is sent back exactly as the router gave it. */
export function plan(s: Snap, c: Change): Plan {
  if (c.kind === 'wifi') {
    const r = s.radios.find((x) => x.radioID === c.radio);
    if (!r) throw new RouterError('Unknown radio.');
    const old = r.settings, next: RadioSettings = { ...old, isEnabled: c.on }, body = (settings: RadioSettings): Json => ({ radios: [{ radioID: r.radioID, settings }] });
    if (c.on) {
      checkName(c.ssid);
      if (c.security !== old.security && !(c.security in SAFE_SECURITY && r.supportedSecurityTypes?.includes(c.security))) throw new RouterError('This router does not offer that type of security.');
      if (c.channel !== old.channel && c.channel !== 0 && !channelsOf(r).includes(c.channel)) throw new RouterError('This router does not offer that channel.');
      Object.assign(next, { ssid: c.ssid, security: c.security, channel: c.channel });
      const key = c.password || old.wpaPersonalSettings?.passphrase || '';
      if (c.security in SAFE_SECURITY) { if (c.password || !key) checkKey(key); next.wpaPersonalSettings = { ...old.wpaPersonalSettings, passphrase: key }; if (!(old.security in SAFE_SECURITY)) { delete next.wepSettings; delete next.wpaEnterpriseSettings; } }
      else if (c.password) throw new RouterError('Choose WPA2 or WPA3 to set a password.');
    }
    const same = (want: RadioSettings) => (x: Snap) => { const g = x.radios.find((y) => y.radioID === r.radioID)?.settings; return g !== undefined && g.isEnabled === want.isEnabled && (!want.isEnabled || (g.ssid === want.ssid && g.security === want.security && (want.channel === 0 || g.channel === want.channel) && g.wpaPersonalSettings?.passphrase === want.wpaPersonalSettings?.passphrase)); };
    return { title: `Wi-Fi ${r.band}`, steps: [{ action: 'wirelessap/SetRadioSettings', body: body(next) }], check: same(next), undo: { title: `Wi-Fi ${r.band}`, steps: [{ action: 'wirelessap/SetRadioSettings', body: body(old) }], check: same(old) } };
  }
  if (c.kind === 'guest') {
    const g = s.guest;
    if (!g) throw new RouterError('This router\'s firmware has no guest network that the app can change.');
    const pack = (x: Guest): Json => ({ isGuestNetworkEnabled: x.isGuestNetworkEnabled, radios: x.radios.map(({ canEnableRadio: _, ...rest }) => rest), ...(x.maxSimultaneousGuests !== undefined && { maxSimultaneousGuests: x.maxSimultaneousGuests }) });
    const next: Guest = { ...g, isGuestNetworkEnabled: c.on };
    if (c.on) {
      checkName(c.ssid);
      if (s.radios.some((r) => r.settings.ssid === c.ssid)) throw new RouterError('Give the guest network another name than your own Wi-Fi.');
      const encrypted = g.radios.some((r) => r.guestWPAPassphrase !== undefined);
      if (c.password) { if (encrypted) checkKey(c.password); else if (!/^[A-Za-z0-9]{4,32}$/.test(c.password)) throw new RouterError('This router only takes 4 to 32 letters and digits as a guest password.'); }
      next.radios = g.radios.map((r) => ({ ...r, isEnabled: r.canEnableRadio !== false, guestSSID: c.ssid, ...(c.password && (r.guestWPAPassphrase !== undefined ? { guestWPAPassphrase: c.password } : { guestPassword: c.password })) }));
    }
    const same = (want: Guest) => (x: Snap) => x.guest?.isGuestNetworkEnabled === want.isGuestNetworkEnabled && (!want.isGuestNetworkEnabled || want.radios.every((r) => x.guest!.radios.find((y) => y.radioID === r.radioID)?.guestSSID === r.guestSSID));
    return { title: 'Guest network', steps: [{ action: 'guestnetwork/SetGuestRadioSettings', body: pack(next) }], check: same(next), undo: { title: 'Guest network', steps: [{ action: 'guestnetwork/SetGuestRadioSettings', body: pack(g) }], check: same(g) } };
  }
  if (c.kind !== 'restart') throw new RouterError('The app cannot change this on this router.');
  return { title: 'Restart', steps: [{ action: 'core/Reboot', body: {} }], check: () => true };
}
export const jnapProtocol: Protocol = {
  can: { guest: true, extend: false },
  model: async (ip) => str((await jnap(ip, 'core/GetDeviceInfo')).modelNumber),
  read, plan,
  send: async (ip, action, body, password) => { await jnap(ip, action, body, password, 30_000); },
  ready: async () => undefined,
  setPassword: async (ip, password, next, s) => { const second = s.services.some((x) => /\/core\/Core[2-9]$/.test(x)); await jnap(ip, second ? 'core/SetAdminPassword2' : 'core/SetAdminPassword', { adminPassword: next, ...(second && { passwordHint: '' }) }, password); },
};

export class Linksys {
  private conns = new Map<string, Conn>();
  private working = false;
  private store: Store;
  private identify: (ip: string, fleetId: string) => Promise<string>;
  /** How long a router gets to come back after a change. Tests use less. */
  patience = { tries: 15, waitMs: 4000 };
  constructor(store: Store, identify: (ip: string, fleetId: string) => Promise<string>) { this.store = store; this.identify = identify; }

  has = (id: string) => this.conns.has(id);
  private conn(id: string) { const c = this.conns.get(id); if (!c) throw new RouterError('Sign in to this router first.'); return c; }
  /** Passwords travel unencrypted to this firmware, so the owner has to say that the way there is safe. */
  async connect(id: string, password: string, allowHttp: boolean, talk: Protocol = jnapProtocol) {
    const d = this.store.fleet().find((x) => x.id === id);
    if (!d?.ip) throw new RouterError('Find the router first.');
    if (!d.spare) throw new RouterError('Tick "This is a spare router" first.');
    if (!allowHttp) throw new RouterError('Confirm that you are connected by cable or through its own protected Wi-Fi.');
    if (!password) throw new RouterError('Enter the router\'s admin password.');
    const mac = await this.identify(d.ip, id), said = await talk.model(d.ip), name = modelInfo(d.model)!.name;
    if (!said || !name.toLowerCase().includes(said.toLowerCase())) throw new RouterError(`This router says it is "${said.slice(0, 40)}", not ${name}. Pick the right entry.`);
    const snap = await talk.read(d.ip, password);
    this.store.pair(id, mac); this.store.audit('Signed in to a Linksys router', `${name}, unencrypted`);
    this.conns.set(id, { talk, ip: d.ip, password, snap, at: Date.now() });
  }
  disconnect(id: string) { this.conns.delete(id); }
  async refresh(id: string) {
    const c = this.conn(id);
    try { await this.identify(c.ip, id); c.snap = await c.talk.read(c.ip, c.password); c.at = Date.now(); c.error = undefined; }
    catch (e) { c.error = (e as Error).message; if (/did not accept/.test(c.error)) this.conns.delete(id); }
  }
  async refreshAll() { if (!this.working) for (const id of [...this.conns.keys()]) await this.refresh(id); }

  /** Sends one change, then reads the router again until it shows the change. Success is only reported when it does. */
  async change(id: string, c: Change): Promise<{ message: string }> {
    if (this.working) throw new RouterError('Wait until the current change is finished.');
    const conn = this.conn(id);
    this.working = true;
    try {
      await this.identify(conn.ip, id);
      if (c.kind === 'restore' && !conn.undo) throw new RouterError('There is nothing to put back.');
      if (c.kind !== 'restore') conn.snap = await conn.talk.read(conn.ip, conn.password);
      const p: Plan = c.kind === 'restore' ? { ...conn.undo!, undo: undefined } : conn.talk.plan(conn.snap, c), pause = () => new Promise((r) => setTimeout(r, this.patience.waitMs));
      // A router often drops the connection while it restarts its Wi-Fi, so silence is not a failure yet.
      const send = (x: Plan['steps'][number]) => conn.talk.send(conn.ip, x.action, x.body, conn.password).then(() => true, (e: Error) => { if (e instanceof Silent) return false; throw e; });
      // From here on something may have changed, so the way back is kept first.
      const before = conn.undo;
      if (p.undo) conn.undo = { ...p.undo, at: Date.now() };
      let sent = await send(p.steps[0]!).catch((e: Error) => { conn.undo = before; throw e; });
      for (const step of p.steps.slice(1)) {
        let ready = false;
        for (let i = 0; i < this.patience.tries && !ready; i++) { await pause(); ready = await this.identify(conn.ip, id).then(() => conn.talk.ready(conn.ip, conn.password)).then(() => true, () => false); }
        if (!ready) throw new RouterError('The router did not come back after the first part of the change. Wait two minutes, press Refresh, and look at its settings.');
        sent = await send(step);
      }
      if (c.kind === 'extend') {
        this.store.audit('Made a router an extender by cable', id); this.store.moveFleet(id, c.ip); this.conns.delete(id);
        return { message: `Now run a cable from a LAN port of your main router to a LAN port of this one, not its Internet port. Its new address is ${c.ip}.` };
      }
      if (c.kind === 'restart') { this.store.audit('Restarted a router', id); if (!sent) throw new RouterError('The router did not confirm the restart. Look at its light.'); return { message: 'The router restarts. This takes about two minutes.' }; }
      for (let i = 0; i < this.patience.tries; i++) {
        await pause();
        const now = await this.identify(conn.ip, id).then(() => conn.talk.read(conn.ip, conn.password)).catch(() => undefined);
        if (!now) continue;
        conn.snap = now; conn.at = Date.now(); conn.error = undefined;
        if (p.check(now)) { if (c.kind === 'restore') conn.undo = undefined; this.store.audit(c.kind === 'restore' ? 'Put back router settings' : 'Changed router settings', p.title); return { message: c.kind === 'restore' ? 'The earlier settings are back.' : 'Done. The router confirms the change.' }; }
      }
      conn.error = 'The router did not confirm the last change.';
      this.store.audit('A router change was not confirmed', p.title);
      throw new RouterError('The router did not confirm the change. If you are on its Wi-Fi, join it again with the new name and password, then press Refresh.');
    } finally { this.working = false; }
  }

  async setPassword(id: string, password: string) {
    if (this.working) throw new RouterError('Wait until the current change is finished.');
    if (!/^[\x21-\x7e]{10,64}$/.test(password)) throw new RouterError('Use 10 to 64 plain characters without spaces.');
    const c = this.conn(id);
    this.working = true;
    try {
      await this.identify(c.ip, id);
      await c.talk.setPassword(c.ip, c.password, password, c.snap);
      c.password = password;
      this.store.audit('Changed a router password', id);
      for (let i = 0; i < this.patience.tries; i++) {
        const ok = await c.talk.read(c.ip, password).then(() => true, (e: Error) => { if (/did not accept/.test(e.message)) throw new RouterError('The router did not take the new password. Try the old one.'); return false; });
        if (ok) return;
        await new Promise((r) => setTimeout(r, this.patience.waitMs));
      }
      throw new RouterError('The router did not confirm the new password yet. Wait two minutes and sign in with it.');
    } finally { this.working = false; }
  }

  /** What the window may see. Wi-Fi and admin passwords never leave this process. */
  view(id: string) {
    const c = this.conns.get(id);
    if (!c) return undefined;
    const s = c.snap, wan = (s.wan?.wanConnection ?? {}) as Json;
    return {
      at: c.at, error: c.error, ip: c.ip, model: s.model, hardware: s.hardware, firmware: s.firmware, busy: this.working, extend: c.talk.can.extend && s.lan !== undefined, undo: c.undo && { title: c.undo.title, at: c.undo.at },
      internet: str(s.wan?.wanStatus), address: str(wan.ipAddress), lan: str(s.lan?.ipAddress), dhcp: s.lan?.isDHCPEnabled === true, devices: s.devices,
      radios: s.radios.map((r) => ({ id: r.radioID, band: r.band, on: r.settings.isEnabled, ssid: r.settings.ssid, channel: r.settings.channel, security: r.settings.security, hasKey: Boolean(r.settings.wpaPersonalSettings?.passphrase), channels: channelsOf(r), choices: [...new Set([r.settings.security, ...(r.supportedSecurityTypes ?? []).filter((x) => x in SAFE_SECURITY)])].map((x) => ({ id: x, label: SAFE_SECURITY[x] ?? (x === 'None' ? 'Open, not safe' : `${x}, old`) })) })),
      guest: s.guest && { on: s.guest.isGuestNetworkEnabled, ssid: s.guest.radios[0]?.guestSSID ?? '', encrypted: s.guest.radios.some((r) => r.guestWPAPassphrase !== undefined) },
    };
  }
}
