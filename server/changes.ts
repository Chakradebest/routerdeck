import { isIPv4 } from 'node:net';
import type { Config, Section, Snapshot, UciOp } from './openwrt.ts';
import type { Finding } from './types.ts';

export class ChangeError extends Error {}
export interface DiffLine { where: string; before: string; after: string }
export interface Plan { title: string; explain: string; ops: UciOp[]; diff: DiffLine[]; warnings: string[]; newAddress?: string }
export type Params = Record<string, unknown>;

const SECRET = /key|password|secret|psk/i;
const show = (option: string, v: unknown): string => (v === undefined || v === '' ? 'not set' : SECRET.test(option) ? 'hidden' : Array.isArray(v) ? v.join(', ') : String(v));
const str = (p: Params, k: string, max = 200) => { const v = p[k]; return typeof v === 'string' ? v.trim().slice(0, max) : ''; };
const list = (v: Section[string] | undefined): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\s+/).filter(Boolean) : []);
const isOn = (v: unknown) => v === '1' || v === 'on' || v === 'true' || v === 'yes' || v === true;

/** Collects operations and derives the preview from them, so the preview can never differ from what is sent. */
class Builder {
  ops: UciOp[] = []; diff: DiffLine[] = []; private s: Snapshot;
  constructor(s: Snapshot) { this.s = s; }
  private conf(c: string): Config { return this.s.configs[c as keyof Snapshot['configs']] ?? {}; }
  set(config: string, section: string, wanted: Record<string, string | string[]>) {
    const cur = this.conf(config)[section] ?? {};
    const values = Object.fromEntries(Object.entries(wanted).filter(([k, v]) => JSON.stringify(cur[k]) !== JSON.stringify(v)));
    if (!Object.keys(values).length) return;
    this.ops.push({ op: 'set', config, section, values });
    for (const [k, v] of Object.entries(values)) this.diff.push({ where: `${config}.${section}.${k}`, before: show(k, cur[k]), after: show(k, v) });
  }
  add(config: string, type: string, name: string, values: Record<string, string | string[]>) {
    if (this.conf(config)[name]) { this.set(config, name, values); return; }
    this.ops.push({ op: 'add', config, type, name, values });
    for (const [k, v] of Object.entries(values)) this.diff.push({ where: `${config}.${name}.${k}`, before: 'new', after: show(k, v) });
  }
  unset(config: string, section: string, options: string[]) {
    const cur = this.conf(config)[section] ?? {}, have = options.filter((o) => cur[o] !== undefined);
    if (!have.length) return;
    this.ops.push({ op: 'delete', config, section, options: have });
    for (const o of have) this.diff.push({ where: `${config}.${section}.${o}`, before: show(o, cur[o]), after: 'removed' });
  }
  remove(config: string, section: string) {
    if (!this.conf(config)[section]) return;
    this.ops.push({ op: 'delete', config, section });
    this.diff.push({ where: `${config}.${section}`, before: 'present', after: 'removed' });
  }
}

export const ofType = (c: Config | undefined, type: string): [string, Section][] => Object.entries(c ?? {}).filter(([, s]) => s['.type'] === type);
const dnsmasq = (s: Snapshot) => { const d = ofType(s.configs.dhcp, 'dnsmasq')[0]; if (!d) throw new ChangeError('This router has no dnsmasq settings.'); return d; };
const zone = (s: Snapshot, name: string) => ofType(s.configs.firewall, 'zone').find(([, z]) => z.name === name);

export const RESOLVERS: Record<string, { label: string; servers: string[] }> = {
  adguard: { label: 'AdGuard DNS: blocks ads, trackers and known malicious sites', servers: ['94.140.14.14', '94.140.15.15'] },
  quad9: { label: 'Quad9: blocks known malicious sites only', servers: ['9.9.9.9', '149.112.112.112'] },
};

function dnsFilter(s: Snapshot, p: Params): Plan {
  const b = new Builder(s), [id] = dnsmasq(s), choice = str(p, 'provider');
  if (choice === 'off') {
    b.unset('dhcp', id, ['server', 'noresolv']);
    return { title: 'Turn DNS filtering off', explain: 'The router goes back to the DNS servers of its internet connection.', ops: b.ops, diff: b.diff, warnings: [] };
  }
  const r = Object.hasOwn(RESOLVERS, choice) ? RESOLVERS[choice]! : undefined;
  if (!r) throw new ChangeError('Choose a DNS filter.');
  b.set('dhcp', id, { noresolv: '1', server: r.servers });
  return { title: 'Turn DNS filtering on', explain: `${r.label}. Every device that uses this router for DNS is covered.`, ops: b.ops, diff: b.diff,
    warnings: ['The chosen company sees the names of the sites your devices look up.', 'Devices with their own DNS setting, and ads served from the same address as the content, are not affected.'] };
}

const CHANNELS: Record<string, string[]> = { '2g': ['auto', ...Array.from({ length: 13 }, (_, i) => String(i + 1))], '5g': ['auto', '36', '40', '44', '48', '149', '153', '157', '161'] };
/** OpenWrt writes "00" for a radio whose country was never chosen. */
export const hasCountry = (r?: Section) => /^[A-Z]{2}$/.test(String(r?.country ?? ''));
function checkName(ssid: string) { if (!ssid || Buffer.byteLength(ssid) > 32) throw new ChangeError('The network name must be 1 to 32 characters.'); }
function checkKey(key: string) { if (!/^[\x20-\x7e]{12,63}$/.test(key)) throw new ChangeError('Use a Wi-Fi password of 12 to 63 plain characters.'); }

function wifi(s: Snapshot, p: Params): Plan {
  const b = new Builder(s), id = str(p, 'section'), i = s.configs.wireless?.[id];
  if (!i || i['.type'] !== 'wifi-iface') throw new ChangeError('Choose one of the router\'s Wi-Fi networks.');
  const radio = String(i.device), r = s.configs.wireless?.[radio];
  if (!r) throw new ChangeError('That network has no radio.');
  const enabled = p.enabled !== false, ssid = str(p, 'ssid', 64), key = str(p, 'key', 64), channel = str(p, 'channel') || String(r.channel ?? 'auto'), encryption = str(p, 'encryption') || String(i.encryption ?? '');
  const warnings: string[] = [];
  checkName(ssid);
  if (channel !== String(r.channel) && !(CHANNELS[String(r.band)] ?? []).includes(channel)) throw new ChangeError('That channel is not offered for this radio.');
  if (enabled && !['psk2', 'sae', 'sae-mixed'].includes(encryption)) throw new ChangeError('Choose WPA2 or WPA3. Open networks are not offered.');
  if (key) checkKey(key);
  else if (enabled && !i.key) throw new ChangeError('This network has no password yet. Enter one.');
  if (enabled && !hasCountry(r)) {
    if (!/^[A-Z]{2}$/.test(str(p, 'country'))) throw new ChangeError('Enter your two-letter country code, so the radio follows local rules.');
  }
  if (encryption === 'sae') warnings.push('Older devices cannot join a WPA3-only network.');
  warnings.push('Devices on this Wi-Fi network drop off for a moment. Stay on the cable while you do this.');
  b.set('wireless', radio, { channel, ...(enabled ? { disabled: '0' } : {}) });
  // OpenWrt applies the last radio's country to all of them, so one unset radio would keep the others off.
  const country = str(p, 'country') || (hasCountry(r) ? String(r.country) : '');
  if (country && !/^[A-Z]{2}$/.test(country)) throw new ChangeError('Enter your two-letter country code.');
  if (country) for (const [each] of ofType(s.configs.wireless, 'wifi-device')) b.set('wireless', each, { country });
  b.set('wireless', id, { ssid, encryption, disabled: enabled ? '0' : '1', ...(key ? { key } : {}) });
  return { title: `Change Wi-Fi "${ssid}"`, explain: 'Changes the name, password, security or channel.', ops: b.ops, diff: b.diff, warnings };
}

function guest(s: Snapshot, p: Params): Plan {
  const b = new Builder(s);
  if (p.enabled === false) {
    for (const [c, n] of [['wireless', 'rd_guest_wifi'], ['firewall', 'rd_guest_dns'], ['firewall', 'rd_guest_dhcp'], ['firewall', 'rd_guest_wan'], ['firewall', 'rd_guest_zone'], ['dhcp', 'rdguest'], ['network', 'rdguest'], ['network', 'rd_guest_dev']] as const) b.remove(c, n);
    return { title: 'Remove the guest network', explain: 'Removes only what RouterDeck added for guests.', ops: b.ops, diff: b.diff, warnings: [] };
  }
  const radio = str(p, 'radio'), ssid = str(p, 'ssid', 64), key = str(p, 'key', 64), r = s.configs.wireless?.[radio];
  if (r?.['.type'] !== 'wifi-device') throw new ChangeError('This router has no usable Wi-Fi radio, so a guest network is not possible.');
  if (isOn(r.disabled) || !hasCountry(r)) throw new ChangeError('Turn on normal Wi-Fi on this radio first.');
  if (!zone(s, 'wan')) throw new ChangeError('This router has no internet zone in its firewall.');
  checkName(ssid); checkKey(key);
  if (s.interfaces.some((i) => i.addresses.some((a) => a.startsWith('10.77.0.')))) if (!s.configs.network?.rdguest) throw new ChangeError('10.77.0.x is already in use on this router.');
  b.add('network', 'device', 'rd_guest_dev', { name: 'br-rdguest', type: 'bridge', bridge_empty: '1' });
  b.add('network', 'interface', 'rdguest', { proto: 'static', device: 'br-rdguest', ipaddr: '10.77.0.1', netmask: '255.255.255.0' });
  b.add('dhcp', 'dhcp', 'rdguest', { interface: 'rdguest', start: '100', limit: '100', leasetime: '2h' });
  b.add('firewall', 'zone', 'rd_guest_zone', { name: 'rdguest', network: ['rdguest'], input: 'REJECT', output: 'ACCEPT', forward: 'REJECT' });
  b.add('firewall', 'forwarding', 'rd_guest_wan', { src: 'rdguest', dest: 'wan' });
  b.add('firewall', 'rule', 'rd_guest_dhcp', { name: 'RouterDeck guest DHCP', src: 'rdguest', proto: ['udp'], dest_port: '67', target: 'ACCEPT', family: 'ipv4' });
  b.add('firewall', 'rule', 'rd_guest_dns', { name: 'RouterDeck guest DNS', src: 'rdguest', proto: ['tcp', 'udp'], dest_port: '53', target: 'ACCEPT' });
  b.add('wireless', 'wifi-iface', 'rd_guest_wifi', { device: radio, mode: 'ap', network: ['rdguest'], ssid, encryption: 'psk2', key, isolate: '1' });
  return { title: `Add guest network "${ssid}"`, explain: 'Guests reach the internet only. They cannot reach this router\'s settings, your other devices or each other.', ops: b.ops, diff: b.diff,
    warnings: ['If this router sits behind your main router, guests could still reach devices on the main network. Isolation there needs an extra rule, which is not included.'] };
}

const sameNet = (a: string, b: string) => a.split('.').slice(0, 3).join('.') === b.split('.').slice(0, 3).join('.');
const lanOf = (s: Snapshot) => { const l = s.configs.network?.lan; if (!l) throw new ChangeError('This router has no standard LAN.'); return l; };
export const lanAddress = (s: Snapshot): string => (list(lanOf(s).ipaddr)[0] ?? '').split('/')[0]!;

export const MODES = {
  router: { label: 'Router', explain: 'Its own network, with its own addresses and firewall. Connect its WAN port to another router if it needs internet.', needs: 'Nothing extra' },
  ap: { label: 'Access point', explain: 'Extends an existing network over a cable. The main router keeps handing out addresses.', needs: 'A free address on the main network, and a cable between LAN ports' },
  switch: { label: 'Switch', explain: 'Like access point, with Wi-Fi turned off. Only the LAN ports are used.', needs: 'A free address on the main network, and a cable between LAN ports' },
} as const;
export const UNAVAILABLE_MODES = [['Repeater or extender', 'Not built. It depends on each radio driver and must be tested on the physical router'], ['Wireless bridge', 'Not built, for the same reason'], ['Mesh', 'Not expected to work with the Broadcom radios here']];

export function currentMode(s: Snapshot): keyof typeof MODES {
  if (!isOn(s.configs.dhcp?.lan?.ignore)) return 'router';
  const ifs = ofType(s.configs.wireless, 'wifi-device');
  return ifs.length > 0 && ifs.every(([, r]) => isOn(r.disabled)) ? 'switch' : 'ap';
}

function mode(s: Snapshot, p: Params, host: string): Plan {
  const b = new Builder(s), m = str(p, 'mode'), address = str(p, 'address') || lanAddress(s), warnings: string[] = [];
  if (!Object.hasOwn(MODES, m)) throw new ChangeError('Choose an operating mode.');
  if (!isIPv4(address)) throw new ChangeError('Enter a valid address for the router.');
  const gateway = str(p, 'gateway'), lan = lanOf(s), moved = address !== lanAddress(s);
  // OpenWrt may store the address as "192.168.1.1/24" in a list, so the same style is written back.
  const styled = Array.isArray(lan.ipaddr) ? [address + (lan.ipaddr[0]?.includes('/') ? `/${lan.ipaddr[0].split('/')[1]}` : '')] : String(lan.ipaddr ?? '').includes('/') ? `${address}/${String(lan.ipaddr).split('/')[1]}` : address;
  if (moved) b.set('network', 'lan', { ipaddr: styled });
  if (m === 'router') {
    b.unset('dhcp', 'lan', ['ignore']);
    b.unset('network', 'lan', ['gateway', 'dns']);
    if (s.configs.dhcp?.lan?.rd_ra !== undefined) { b.set('dhcp', 'lan', { ra: String(s.configs.dhcp.lan.rd_ra), dhcpv6: String(s.configs.dhcp.lan.rd_dhcpv6 ?? 'server') }); if (s.configs.dhcp.lan.dhcpv4 === 'disabled') b.set('dhcp', 'lan', { dhcpv4: 'server' }); b.unset('dhcp', 'lan', ['rd_ra', 'rd_dhcpv6']); }
    warnings.push('Unplug its LAN ports from your main network BEFORE applying. In this mode it hands out addresses, and two routers doing that disrupts your home network.');
  } else {
    if (gateway) {
      if (!isIPv4(gateway) || !sameNet(gateway, address) || gateway === address) throw new ChangeError('The main router\'s address must be on the same network as this router\'s new address, and different from it.');
      b.set('network', 'lan', { gateway, dns: [gateway] });
    } else warnings.push('Without the main router\'s address, this router itself has no internet for updates. Devices behind it still work.');
    const d = s.configs.dhcp?.lan ?? {};
    b.set('dhcp', 'lan', { ignore: '1', ...(d.ra && d.ra !== 'disabled' ? { rd_ra: String(d.ra), rd_dhcpv6: String(d.dhcpv6 ?? 'disabled') } : {}), ...(d.ra ? { ra: 'disabled' } : {}), ...(d.dhcpv6 ? { dhcpv6: 'disabled' } : {}), ...(d.dhcpv4 ? { dhcpv4: 'disabled' } : {}) });
    if (m === 'ap' && currentMode({ ...s, configs: { ...s.configs, dhcp: { lan: { ignore: '1' } } } }) === 'switch') warnings.push('Wi-Fi is off on this router. Turn it on in the Wi-Fi panel afterwards.');
    if (m === 'switch') for (const [id] of ofType(s.configs.wireless, 'wifi-device')) b.set('wireless', id, { disabled: '1' });
    warnings.push('After this, the router no longer gives your PC an address. Set a fixed one on the PC first, as the connection page explains.', 'Use only LAN ports. The WAN port is not part of this mode.', 'Make sure no other device uses the chosen address.');
  }
  if (moved && !sameNet(address, host)) warnings.push(`Your PC must be able to reach ${address} within the safety time, or the router undoes the change by itself.`);
  return { title: `Switch to ${MODES[m as keyof typeof MODES].label.toLowerCase()} mode`, explain: MODES[m as keyof typeof MODES].explain, ops: b.ops, diff: b.diff, warnings, newAddress: moved ? address : undefined };
}

const B64KEY = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;
export function parseWireGuard(text: string) {
  const sections: Record<string, Record<string, string>[]> = {};
  let cur: Record<string, string> | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/[#;].*$/, '').trim(), head = /^\[(\w+)\]$/.exec(line), kv = /^(\w+)\s*=\s*(.+)$/.exec(line);
    if (head) (sections[head[1]!.toLowerCase()] ??= []).push((cur = {}));
    else if (kv && cur) { const k = kv[1]!.toLowerCase(); cur[k] = cur[k] ? `${cur[k]},${kv[2]!.trim()}` : kv[2]!.trim(); }
  }
  const i = sections.interface?.[0], peer = sections.peer?.[0];
  if (!i || !peer || sections.interface!.length > 1 || sections.peer!.length > 1) throw new ChangeError('Paste a WireGuard file with one [Interface] and one [Peer].');
  const items = (v?: string) => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const end = /^(\[[0-9a-f:]+\]|[\w.-]+):(\d{1,5})$/i.exec(peer.endpoint ?? '');
  const cidr = (v: string) => /^[0-9a-f.:]+(\/\d{1,3})?$/i.test(v);
  if (!B64KEY.test(i.privatekey ?? '') || !B64KEY.test(peer.publickey ?? '') || (peer.presharedkey && !B64KEY.test(peer.presharedkey))) throw new ChangeError('A key in this WireGuard file is not valid.');
  if (!end || Number(end[2]) > 65535 || Number(end[2]) < 1) throw new ChangeError('The WireGuard file has no valid Endpoint.');
  const addresses = items(i.address), allowed = items(peer.allowedips), dns = items(i.dns).filter((d) => /^[0-9a-f.:]+$/i.test(d));
  if (!addresses.length || !allowed.length || ![...addresses, ...allowed].every(cidr)) throw new ChangeError('The Address or AllowedIPs in this WireGuard file is not valid.');
  return { privateKey: i.privatekey!, addresses, dns, publicKey: peer.publickey!, presharedKey: peer.presharedkey, host: end[1]!.replace(/[[\]]/g, ''), port: end[2]!, allowed, mtu: /^\d{3,4}$/.test(i.mtu ?? '') ? i.mtu : undefined };
}

function vpn(s: Snapshot, p: Params): Plan {
  const b = new Builder(s), wan = zone(s, 'wan');
  if (p.enabled === false) {
    b.remove('network', 'rd_vpn_peer'); b.remove('network', 'rdvpn');
    if (wan) { const n = list(wan[1].network); if (n.includes('rdvpn')) b.set('firewall', wan[0], { network: n.filter((x) => x !== 'rdvpn') }); }
    return { title: 'Remove the VPN', explain: 'Removes only the WireGuard connection RouterDeck added.', ops: b.ops, diff: b.diff, warnings: [] };
  }
  if (!s.protocols.includes('wireguard')) throw new ChangeError('WireGuard is not installed on this router. Install the package "luci-proto-wireguard" in the router\'s own Software page first.');
  if (!wan) throw new ChangeError('This router has no internet zone in its firewall.');
  const w = parseWireGuard(str(p, 'config', 5000));
  b.add('network', 'interface', 'rdvpn', { proto: 'wireguard', private_key: w.privateKey, addresses: w.addresses, ...(w.dns.length ? { dns: w.dns } : {}), ...(w.mtu ? { mtu: w.mtu } : {}) });
  b.add('network', 'wireguard_rdvpn', 'rd_vpn_peer', { public_key: w.publicKey, endpoint_host: w.host, endpoint_port: w.port, allowed_ips: w.allowed, route_allowed_ips: '1', persistent_keepalive: '25', ...(w.presharedKey ? { preshared_key: w.presharedKey } : {}) });
  const n = list(wan[1].network);
  if (!n.includes('rdvpn')) b.set('firewall', wan[0], { network: [...n, 'rdvpn'] });
  const all = w.allowed.some((a) => a.endsWith('/0'));
  return { title: 'Add a WireGuard VPN', explain: all ? 'All internet traffic of devices behind this router goes through the VPN.' : `Only traffic for ${w.allowed.join(', ')} goes through the VPN.`, ops: b.ops, diff: b.diff,
    warnings: ['There is no kill switch. If the VPN drops, traffic may use the normal connection.', ...(w.allowed.some((a) => a.includes(':')) ? [] : ['This file covers IPv4 only. IPv6 traffic would go around the VPN.'])] };
}

function closeWan(s: Snapshot): Plan {
  const b = new Builder(s), wan = zone(s, 'wan');
  if (!wan) throw new ChangeError('This router has no internet zone in its firewall.');
  b.set('firewall', wan[0], { input: 'REJECT', forward: 'REJECT' });
  return { title: 'Close the internet side', explain: 'Refuses new connections arriving from the internet side.', ops: b.ops, diff: b.diff, warnings: ['If this PC is connected to the router\'s WAN port, you lose access and the router undoes the change by itself.'] };
}
function disableRule(s: Snapshot, p: Params): Plan {
  const b = new Builder(s), id = str(p, 'section'), r = s.configs.firewall?.[id];
  if (!r || !['rule', 'redirect'].includes(String(r['.type']))) throw new ChangeError('That firewall rule no longer exists.');
  b.set('firewall', id, { enabled: '0' });
  return { title: `Turn off firewall rule "${String(r.name ?? id)}"`, explain: 'The rule stays in the router and can be turned on again there.', ops: b.ops, diff: b.diff, warnings: ['Anything that relied on this rule stops being reachable.'] };
}
function upnpOff(s: Snapshot): Plan {
  const b = new Builder(s), u = ofType(s.configs.upnpd, 'upnpd')[0];
  if (!u) throw new ChangeError('UPnP is not installed on this router.');
  b.set('upnpd', u[0], { enabled: '0' });
  return { title: 'Turn UPnP off', explain: 'Devices can no longer open ports by themselves.', ops: b.ops, diff: b.diff, warnings: ['Some games and calls may need a manual port forward.'] };
}

export function planChange(kind: string, p: Params, s: Snapshot, host: string): Plan {
  const plan = kind === 'dns-filter' ? dnsFilter(s, p) : kind === 'wifi' ? wifi(s, p) : kind === 'guest' ? guest(s, p) : kind === 'mode' ? mode(s, p, host)
    : kind === 'vpn' ? vpn(s, p) : kind === 'close-wan' ? closeWan(s) : kind === 'disable-rule' ? disableRule(s, p) : kind === 'upnp-off' ? upnpOff(s) : undefined;
  if (!plan) throw new ChangeError('Unknown change.');
  if (plan.ops.length === 0) throw new ChangeError('The router already has these settings. Nothing to change.');
  return plan;
}

export interface ReviewItem extends Finding { fix?: { kind: string; params: Params; label: string } }

/** Reviews firewall and access settings. Every finding quotes the setting it is based on. */
export function reviewRouter(s: Snapshot): ReviewItem[] {
  const out: ReviewItem[] = [], fw = s.configs.firewall;
  if (s.emptyPassword) out.push({ id: 'no-password', severity: 'critical', title: 'The router has no password', evidence: 'Signing in with an empty password worked.', advice: 'Set one in the router\'s own page under System > Administration, then connect again.' });
  if (!fw) { out.push({ id: 'fw-unreadable', severity: 'warning', title: 'The firewall settings could not be read', evidence: 'The router returned no firewall configuration.' }); return out; }
  const wan = zone(s, 'wan'), defaults = ofType(fw, 'defaults')[0]?.[1];
  if (!wan) out.push({ id: 'no-wan', severity: 'warning', title: 'No internet zone in the firewall', evidence: 'No zone named "wan" exists.', advice: 'Normal for an access point. On a router, restore the default firewall.' });
  else {
    const open = ['input', 'forward'].filter((k) => String(wan[1][k] ?? defaults?.[k] ?? 'REJECT').toUpperCase() === 'ACCEPT');
    out.push(open.length ? { id: 'wan-open', severity: 'critical', title: 'The firewall accepts connections from the internet side', evidence: open.map((k) => `wan.${k} is ACCEPT`).join(', '), advice: 'Close it unless you know why it is open.', fix: { kind: 'close-wan', params: {}, label: 'Close it' } }
      : { id: 'wan-open', severity: 'good', title: 'The internet side is closed by default', evidence: `wan.input is ${String(wan[1].input ?? defaults?.input ?? 'REJECT')}, wan.forward is ${String(wan[1].forward ?? defaults?.forward ?? 'REJECT')}` });
    for (const [id, r] of ofType(fw, 'rule')) {
      if (r.src !== 'wan' || r.target !== 'ACCEPT' || r.dest !== undefined || r.enabled === '0') continue;
      const ports = list(r.dest_port).flatMap((x) => x.split(' ')), admin = ports.filter((x) => ['22', '23', '80', '443'].includes(x)), anyPort = ports.length === 0 && !list(r.proto).some((x) => ['icmp', 'igmp', 'esp', 'ah'].includes(x));
      if (admin.length || anyPort) out.push({ id: `rule-${id}`, severity: 'critical', title: 'A rule opens the router itself to the internet side', evidence: `"${String(r.name ?? id)}" accepts ${admin.length ? `port ${admin.join(', ')}` : 'every port'} from wan.`, advice: 'Use a VPN for remote management instead.', fix: { kind: 'disable-rule', params: { section: id }, label: 'Turn rule off' } });
    }
  }
  const redirects = ofType(fw, 'redirect').filter(([, r]) => r.enabled !== '0' && r.src === 'wan');
  for (const [id, r] of redirects) out.push({ id: `redirect-${id}`, severity: 'warning', title: 'A port is forwarded from the internet side', evidence: `"${String(r.name ?? id)}": port ${String(r.src_dport ?? 'any')} goes to ${String(r.dest_ip ?? 'a device')}.`, advice: 'Turn it off if you no longer use it.', fix: { kind: 'disable-rule', params: { section: id }, label: 'Turn off' } });
  if (!redirects.length) out.push({ id: 'redirects', severity: 'good', title: 'No ports are forwarded', evidence: 'No active port forwards from wan.' });
  if (ofType(s.configs.upnpd, 'upnpd').some(([, u]) => isOn(u.enabled))) out.push({ id: 'upnp', severity: 'warning', title: 'UPnP is on', evidence: 'upnpd.enabled is 1', advice: 'Devices can open ports without asking you.', fix: { kind: 'upnp-off', params: {}, label: 'Turn UPnP off' } });
  for (const [id, w] of ofType(s.configs.wireless, 'wifi-iface')) {
    const enc = String(w.encryption ?? 'none');
    if (isOn(w.disabled) || isOn(s.configs.wireless?.[String(w.device)]?.disabled) || /^(psk2|sae|psk-mixed\+ccmp)/.test(enc)) continue;
    out.push({ id: `wifi-${id}`, severity: 'critical', title: `Wi-Fi "${String(w.ssid ?? id)}" is weakly protected`, evidence: `encryption is ${enc}`, advice: 'Set WPA2 or WPA3 in the Wi-Fi panel.' });
  }
  for (const [, d] of ofType(s.configs.dropbear, 'dropbear')) if (!s.emptyPassword && isOn(d.enable ?? '1') && String(d.PasswordAuth ?? 'on') !== 'off' && d.PasswordAuth !== '0') out.push({ id: 'ssh-password', severity: 'info', title: 'SSH accepts passwords', evidence: `PasswordAuth is ${String(d.PasswordAuth ?? 'on')}`, advice: 'Fine on a private network with a strong password. Keys are safer.' });
  const order = { critical: 0, warning: 1, info: 2, good: 3 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}
