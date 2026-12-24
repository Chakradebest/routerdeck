import { test } from 'node:test';
import assert from 'node:assert/strict';
import { currentMode, parseWireGuard, planChange, reviewRouter } from '../server/changes.ts';
import type { Snapshot } from '../server/openwrt.ts';
import { interpretNetwork } from '../server/collect.ts';

const KEY = `${'A'.repeat(42)}A=`;
const snap = (): Snapshot => ({
  board: { model: 'Netgear R8000', boardName: 'netgear,r8000', release: 'OpenWrt 25.12.7', hostname: 'lab' },
  system: { uptime: 1, load: 0, memTotal: 1, memAvailable: 1, rootTotal: 1, rootFree: 1 }, interfaces: [], leases: [], protocols: ['static', 'wireguard'], emptyPassword: false,
  configs: {
    network: { lan: { '.type': 'interface', proto: 'static', ipaddr: '192.168.1.1/24' }, wan: { '.type': 'interface', proto: 'dhcp' } },
    wireless: { radio0: { '.type': 'wifi-device', band: '2g', channel: '1', country: '00', disabled: '1' }, default_radio0: { '.type': 'wifi-iface', device: 'radio0', ssid: 'OpenWrt', encryption: 'none' } },
    dhcp: { cfg01: { '.type': 'dnsmasq' }, lan: { '.type': 'dhcp', ra: 'server', dhcpv6: 'server', dhcpv4: 'server' } },
    firewall: { cfg02: { '.type': 'defaults', input: 'REJECT' }, cfg03: { '.type': 'zone', name: 'wan', network: ['wan', 'wan6'], input: 'REJECT', forward: 'REJECT' } },
    dropbear: { main: { '.type': 'dropbear' } }, upnpd: undefined,
  },
});

test('previews hide secrets while the change still carries them', () => {
  const p = planChange('wifi', { section: 'default_radio0', ssid: 'Lab', key: 'a-very-secret-key', encryption: 'psk2', channel: '6', country: 'NL' }, snap(), '192.168.1.1');
  assert.doesNotMatch(JSON.stringify([p.diff, p.title, p.warnings]), /a-very-secret-key/);
  assert.match(JSON.stringify(p.ops), /a-very-secret-key/);
});
test('Wi-Fi refuses open networks, short passwords, a missing country and odd channels', () => {
  const base = { section: 'default_radio0', ssid: 'Lab', key: 'long-enough-key', encryption: 'psk2', country: 'NL' };
  for (const bad of [{ encryption: 'none' }, { key: 'short' }, { key: '' }, { country: '' }, { country: '00' }, { channel: '36' }, { ssid: '' }, { ssid: 'x'.repeat(33) }, { section: 'radio0' }])
    assert.throws(() => planChange('wifi', { ...base, ...bad }, snap(), ''), JSON.stringify(bad));
});
test('the country is set on every radio, because OpenWrt uses the last one for all', () => {
  const s = snap(); s.configs.wireless!.radio1 = { '.type': 'wifi-device', band: '5g', channel: '36', country: '00', disabled: '1' };
  const p = planChange('wifi', { section: 'default_radio0', ssid: 'Lab', key: 'long-enough-key', encryption: 'psk2', country: 'NL' }, s, '');
  assert.deepEqual(p.diff.filter((d) => d.where.endsWith('.country')).map((d) => d.where), ['wireless.radio0.country', 'wireless.radio1.country']);
});
test('access point mode stops address handout, and router mode restores the exact earlier values', () => {
  const s = snap(); s.configs.wireless!.radio0!.disabled = '0';
  const before = structuredClone(s.configs.dhcp!.lan);
  const run = (p: ReturnType<typeof planChange>) => { for (const o of p.ops) { const c = s.configs[o.config as 'dhcp']!; if (o.op === 'delete') for (const k of o.options ?? []) delete c[o.section]![k]; else if (o.op === 'set') Object.assign(c[o.section]!, o.values); } };
  const ap = planChange('mode', { mode: 'ap', address: '192.168.50.2', gateway: '192.168.50.1' }, s, '192.168.1.1');
  assert.equal(ap.newAddress, '192.168.50.2');
  run(ap);
  assert.equal(currentMode(s), 'ap');
  assert.equal(s.configs.network!.lan!.ipaddr, '192.168.50.2/24');
  assert.deepEqual([s.configs.dhcp!.lan!.ra, s.configs.dhcp!.lan!.dhcpv4], ['disabled', 'disabled']);
  run(planChange('mode', { mode: 'router', address: '192.168.1.1' }, s, '192.168.50.2'));
  assert.equal(currentMode(s), 'router');
  assert.deepEqual(s.configs.dhcp!.lan, before);
  assert.equal(s.configs.network!.lan!.gateway, undefined);
});
test('mode refuses a main router address on another network', () => {
  assert.throws(() => planChange('mode', { mode: 'ap', address: '192.168.50.2', gateway: '192.168.1.1' }, snap(), ''));
  assert.throws(() => planChange('mode', { mode: 'constructor' }, snap(), ''));
});
test('review finds an open internet side, exposed admin ports, forwards and weak Wi-Fi', () => {
  const s = snap(), f = s.configs.firewall!;
  assert.deepEqual(reviewRouter(s).filter((x) => x.severity === 'critical'), []);
  f.cfg03!.input = 'ACCEPT';
  f.r1 = { '.type': 'rule', name: 'ssh', src: 'wan', target: 'ACCEPT', proto: 'tcp', dest_port: '22' };
  f.r2 = { '.type': 'rule', name: 'ping', src: 'wan', target: 'ACCEPT', proto: 'icmp' };
  f.r3 = { '.type': 'redirect', name: 'cam', src: 'wan', src_dport: '8080', dest_ip: '192.168.1.9' };
  s.configs.wireless!.radio0!.disabled = '0';
  assert.deepEqual(reviewRouter(s).filter((x) => x.severity === 'critical').map((x) => x.id).sort(), ['rule-r1', 'wan-open', 'wifi-default_radio0']);
  assert.ok(reviewRouter(s).some((x) => x.id === 'redirect-r3'));
  assert.deepEqual(planChange('close-wan', {}, s, '').ops, [{ op: 'set', config: 'firewall', section: 'cfg03', values: { input: 'REJECT' } }]);
});
test('WireGuard files are parsed strictly', () => {
  const good = `[Interface]\nPrivateKey = ${KEY}\nAddress = 10.2.0.2/32\nDNS = 10.2.0.1\n[Peer]\nPublicKey = ${KEY}\nAllowedIPs = 0.0.0.0/0, ::/0\nEndpoint = vpn.example.com:51820`;
  assert.equal(parseWireGuard(good).port, '51820');
  for (const bad of ['', good.replace(KEY, 'nope'), good.replace(':51820', ''), good.replace('0.0.0.0/0', '$(reboot)'), good.replace('51820', '99999')]) assert.throws(() => parseWireGuard(bad));
  const s = snap(); s.protocols = ['static'];
  assert.throws(() => planChange('vpn', { config: good }, s, ''), /not installed/);
});
test('a spare router that takes over the internet route is not mistaken for the main one', () => {
  const v = interpretNetwork({
    routes: [{ alias: 'Wi-Fi', index: 1, gw: '192.168.1.1', metric: 35 }, { alias: 'Ethernet', index: 2, gw: '192.168.1.1', metric: 5 }],
    ips: [{ index: 1, ip: '192.168.1.20', prefix: 24 }, { index: 2, ip: '192.168.1.100', prefix: 24 }], dns: [], profiles: [], fw: [],
    adapters: [{ name: 'Wi-Fi', index: 1, desc: '', up: true, wired: false, metric: 35 }, { name: 'Ethernet', index: 2, desc: '', up: true, wired: true, metric: 5 }],
    neigh: [{ index: 1, ip: '192.168.1.1', mac: 'AA-00-00-00-00-01', state: 'Reachable' }, { index: 2, ip: '192.168.1.1', mac: 'BB-00-00-00-00-01', state: 'Reachable' }],
  }, ['aa:00:00:00:00:01']);
  assert.equal(v.info!.interfaceAlias, 'Wi-Fi');
  assert.equal(v.internetVia, 'Ethernet');
  assert.equal(v.ports[0]!.gateway, '192.168.1.1');
});
