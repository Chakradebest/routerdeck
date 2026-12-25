import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linuxNetwork, linuxWifi, macNetwork, macTraffic, macWifi } from '../server/platform/parse.ts';
import { interpretNetwork, parsePing } from '../server/collect.ts';
import { catalogInfo, guessModel, modelInfo, searchCatalog } from '../server/catalog.ts';
import { Store } from '../server/store.ts';

const MAIN = ['aa:00:00:00:00:01'];
test('Linux: the main network is recognised next to a spare router on the cable', () => {
  const raw = linuxNetwork([{ dst: 'default', gateway: '192.168.1.1', dev: 'enp3s0', metric: 100 }, { dst: 'default', gateway: '192.168.50.1', dev: 'wlp2s0', metric: 600 }],
    [{ ifname: 'enp3s0', operstate: 'UP', addr_info: [{ local: '192.168.1.20', prefixlen: 24 }] }, { ifname: 'wlp2s0', operstate: 'UP', addr_info: [{ local: '192.168.50.7', prefixlen: 24 }] }],
    [{ dst: '192.168.1.1', dev: 'enp3s0', lladdr: 'bb:00:00:00:00:01', state: ['REACHABLE'] }, { dst: '192.168.50.1', dev: 'wlp2s0', lladdr: 'aa:00:00:00:00:01', state: ['STALE'] }, { dst: '192.168.50.9', dev: 'wlp2s0', state: ['FAILED'] }],
    'nameserver 192.168.50.1\nsearch lan\n', { enp3s0: 'wired', wlp2s0: 'wifi' });
  const v = interpretNetwork(raw, MAIN);
  assert.deepEqual([v.info!.interfaceAlias, v.info!.ipv4, v.info!.dns, v.internetVia], ['wlp2s0', '192.168.50.7', ['192.168.50.1'], 'enp3s0']);
  assert.deepEqual(v.ports.map((p) => [p.name, p.gateway]), [['enp3s0', '192.168.1.1']]);
});
test('Linux: nmcli lines, with colons inside names', () => {
  const { aps, own } = linuxWifi('*:Home\\: Up:AA\\:BB\\:CC\\:00\\:00\\:01:149:5745 MHz:88:WPA2:540 Mbit/s\n :Open:AA\\:BB\\:CC\\:00\\:00\\:02:6:2437 MHz:40::54 Mbit/s\n :Both:AA\\:BB\\:CC\\:00\\:00\\:03:1:2412 MHz:20:WPA2 WPA3:54 Mbit/s\n');
  assert.deepEqual([own!.ssid, own!.bssid, own!.band, own!.channel], ['Home: Up', 'aa:bb:cc:00:00:01', '5 GHz', 149]);
  assert.deepEqual(aps.map((a) => a.authentication), ['WPA2-Personal', 'Open', 'WPA2/WPA3-Personal']);
});
const IFCONFIG = `lo0: flags=8049<UP> mtu 16384\n\tinet 127.0.0.1 netmask 0xff000000\nen0: flags=8863<UP> mtu 1500\n\tether a4:83:e7:00:00:01\n\tinet 192.168.50.7 netmask 0xffffff00 broadcast 192.168.50.255\n\tstatus: active\nen7: flags=8863<UP> mtu 1500\n\tstatus: inactive`;
test('macOS: addresses, ports, DNS, firewall and short hardware addresses', () => {
  const raw = macNetwork({ routes: 'Routing tables\n\nInternet:\nDestination        Gateway            Flags               Netif Expire\ndefault            192.168.50.1       UGScg                 en0\n', ifconfig: IFCONFIG,
    ports: 'Hardware Port: USB 10/100/1000 LAN\nDevice: en7\nEthernet Address: x\n\nHardware Port: Wi-Fi\nDevice: en0\nEthernet Address: y\n', dns: 'resolver #1\n  nameserver[0] : 192.168.50.1\n  nameserver[1] : fe80::1\n', arp: '? (192.168.50.1) at aa:0:0:0:0:1 on en0 ifscope [ethernet]\n? (192.168.50.9) at (incomplete) on en0\n', firewall: 'Firewall is enabled. (State = 1)' });
  const v = interpretNetwork(raw, MAIN);
  assert.deepEqual([v.info!.gatewayMac, v.info!.prefix, v.info!.dns, v.info!.firewall[0]!.enabled, v.onMain], ['aa:00:00:00:00:01', 24, ['192.168.50.1'], true, true]);
  assert.deepEqual(v.ports.map((p) => [p.name, p.connected]), [['USB 10/100/1000 LAN', false]]);
});
test('macOS: Wi-Fi with hidden names, and traffic counters', () => {
  const w = macWifi(JSON.stringify({ SPAirPortDataType: [{ spairport_airport_interfaces: [{ _name: 'en0', spairport_current_network_information: { _name: '<redacted>', spairport_network_channel: '149 (5GHz, 80MHz)', spairport_security_mode: 'spairport_security_mode_wpa2_personal', spairport_signal_noise: '-50 dBm / -90 dBm' }, spairport_airport_other_local_wireless_networks: [{ _name: 'X', spairport_network_channel: '6 (2GHz, 20MHz)', spairport_security_mode: 'spairport_security_mode_none' }] }] }] }));
  assert.deepEqual([w.own!.ssid, w.own!.signalPct, w.own!.authentication, w.aps.length, w.aps[1]!.band, w.aps[1]!.authentication], [undefined, 100, 'WPA2-Personal', 2, '2.4 GHz', 'Open']);
  assert.deepEqual(macTraffic('Name  Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll\nen0   1500  <Link#4>    a4:83:e7:00:00:01   10     0      1234       5     0        567     0\nlo0   16384 <Link#1>                        1     0      9       1     0        9     0\n'), [{ name: 'en0', rx: 1234, tx: 567 }, { name: 'lo0', rx: 9, tx: 9 }]);
});
test('ping replies of all three systems', () => {
  assert.equal(parsePing('64 bytes from 1.1.1.1: icmp_seq=1 ttl=57 time=12.4 ms'), 12.4);
  assert.equal(parsePing('64 bytes from 1.1.1.1: icmp_seq=0 ttl=57 time=12.449 ms'), 12.449);
  assert.equal(parsePing('Antwoord van 1.1.1.1: bytes=32 tijd=14ms TTL=57'), 14);
  assert.equal(parsePing('1 packets transmitted, 0 received, 100% packet loss, time 0ms'), null);
});
test('the catalogue finds routers of many brands and never guesses from vague text', () => {
  assert.ok(catalogInfo.routers > 3000 && catalogInfo.brands > 300);
  for (const q of ['tp-link archer c7', 'asus rt-ac68u', 'sercomm h500', 'gl.inet', 'fritz 7530', 'xiaomi ax3600', 'ea6900']) assert.ok(searchCatalog(q).length > 0, q);
  assert.equal(searchCatalog('')[0]!.model, 'r8000');
  assert.deepEqual(searchCatalog('zzzz nothing'), []);
  for (const h of searchCatalog('tp-link', 30)) { const i = modelInfo(h.model)!; assert.ok(i.name && i.verdict('').sources[0]!.startsWith('https://')); }
  assert.match(modelInfo(guessModel('TP-LINK Archer C7')!)!.name, /Archer C7/);
  assert.equal(guessModel('Netgear R8000'), 'r8000');
  for (const t of ['Router Login', 'Welcome', 'Wireless N Router 300M', '']) assert.equal(guessModel(t), undefined, t);
});
test('any router can be added, renamed models survive, and removal is clean', () => {
  const s = new Store(':memory:'), id = s.addFleet(searchCatalog('sercomm')[0]!.model);
  assert.match(s.fleet()[0]!.name, /Sercomm/); s.removeFleet(id); assert.equal(s.fleet().length, 0);
});
