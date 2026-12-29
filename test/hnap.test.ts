import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { blocks, hnapProtocol, value } from '../server/hnap.ts';
import { parseHnap } from '../server/inspect.ts';
import { Linksys } from '../server/linksys.ts';
import { Store } from '../server/store.ts';

// A pretend E2500 that answers in the formats of Cisco's HNAP Device Kit.
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const RADIO = ['Enabled', 'Mode', 'SSID', 'SSIDBroadcast', 'ChannelWidth', 'Channel', 'SecondaryChannel', 'QoS'], SEC = ['Enabled', 'Type', 'Encryption', 'Key', 'KeyRenewal', 'RadiusIP1', 'RadiusPort1', 'RadiusSecret1', 'RadiusIP2', 'RadiusPort2', 'RadiusSecret2'];
const one = (SSID: string) => ({ radio: { Enabled: 'true', Mode: '802.11bgn', SSID, SSIDBroadcast: 'true', ChannelWidth: '0', Channel: '0', SecondaryChannel: '0', QoS: 'true' } as Record<string, string>, sec: { Enabled: 'true', Type: 'WPA2-PSK', Encryption: 'AES', Key: 'old & <wifi> key', KeyRenewal: '3600', RadiusIP1: '', RadiusPort1: '0', RadiusSecret1: '', RadiusIP2: '', RadiusPort2: '0', RadiusSecret2: '' } as Record<string, string> });
const fresh = () => ({ password: 'admin', name: 'Cisco00001', radios: { 'RADIO_2.4GHz': one('Cisco00001'), 'RADIO_5GHz': one('Cisco00001-5') } as Record<string, ReturnType<typeof one>>, lan: { RouterIPAddress: '192.168.1.1', RouterSubnetMask: '255.255.255.0', DHCPServerEnabled: 'true', IPAddressFirst: '192.168.1.100', IPAddressLast: '192.168.1.149', LeaseTime: '1440' } as Record<string, string>, busy: 0, refuse: '', gone: false, sets: [] as string[] });
let r = fresh(), server: Server, ip = '';
const xml = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => (v === '' ? `<${k} />` : `<${k}>${esc(v)}</${k}>`)).join('\n');
const info = () => `<VendorName>Linksys</VendorName><DeviceName>${r.name}</DeviceName><ModelName>E2500</ModelName><FirmwareVersion>1.0.00 build 12</FirmwareVersion><SOAPActions><string>http://purenetworks.com/HNAP1/GetWLanRadios</string></SOAPActions>`;
before(async () => {
  server = createServer(async (q, s) => {
    let b = ''; for await (const c of q) b += c;
    const out = (a: string, inner: string, res = 'OK') => { s.setHeader('content-type', 'text/xml'); s.end(`<?xml version="1.0" encoding="utf-8"?>\n<Envelope xmlns="http://schemas.xmlsoap.org/soap/envelope/"><Body><${a}Response xmlns="http://purenetworks.com/HNAP1/"><${a}Result>${res}</${a}Result>${inner}</${a}Response></Body></Envelope>`); };
    if (q.method === 'GET') return out('GetDeviceSettings', info());
    const a = /^"http:\/\/purenetworks\.com\/HNAP1\/(\w+)"$/.exec(String(q.headers.soapaction))?.[1] ?? '';
    if (q.headers.authorization !== `Basic ${Buffer.from(`admin:${r.password}`).toString('base64')}`) { s.statusCode = 401; return s.end('<html>401</html>'); }
    if (r.busy > 0) { r.busy--; q.socket.destroy(); return; }
    const id = value(b, 'RadioID'), radio = r.radios[id];
    if (a === 'IsDeviceReady') return out(a, '');
    if (a === 'GetDeviceSettings') return out(a, info());
    if (a === 'GetWLanRadios') return out(a, `<RadioInfos>${Object.keys(r.radios).map((k) => `<RadioInfo><RadioID>${k}</RadioID><Frequency>${k.includes('5GHz') ? 5 : 2}</Frequency><SupportedModes><string>802.11bgn</string></SupportedModes><Channels>${(k.includes('5GHz') ? [36, 40] : [1, 6, 11]).map((c) => `<int>${c}</int>`).join('')}</Channels><WideChannels><WideChannel><Channel>3</Channel><SecondaryChannels><int>1</int><int>5</int></SecondaryChannels></WideChannel></WideChannels><SupportedSecurity><SecurityInfo><SecurityType>WEP-OPEN</SecurityType><Encryptions><string>WEP-64</string></Encryptions></SecurityInfo><SecurityInfo><SecurityType>WPA2-PSK</SecurityType><Encryptions><string>AES</string><string>TKIPORAES</string></Encryptions></SecurityInfo></SupportedSecurity></RadioInfo>`).join('')}</RadioInfos>`);
    if (a === 'GetWLanRadioSettings') return out(a, xml(radio!.radio));
    if (a === 'GetWLanRadioSecurity') return out(a, xml(radio!.sec));
    if (a === 'GetRouterLanSettings2') return out(a, xml(r.lan));
    if (a === 'GetConnectedDevices') return out(a, '<ConnectedClients><ConnectedClient><MacAddress>02:AA:00:00:00:01</MacAddress><DeviceName>Laptop</DeviceName><Active>true</Active></ConnectedClient><ConnectedClient><MacAddress>02:AA:00:00:00:02</MacAddress><DeviceName>Old</DeviceName><Active>false</Active></ConnectedClient></ConnectedClients>');
    r.sets.push(a);
    if (r.refuse === a) return out(a, '', 'ERROR_BAD_CHANNEL');
    // Cisco's rule: a field that is missing or empty is cleared.
    const take = (names: string[]) => Object.fromEntries(names.map((n) => [n, value(b, n)]));
    if (a === 'SetWLanRadioSettings') { radio!.radio = take(RADIO); r.busy = 2; return out(a, '', 'REBOOT'); }
    if (a === 'SetWLanRadioSecurity') { radio!.sec = take(SEC); r.busy = 2; return out(a, '', 'REBOOT'); }
    if (a === 'SetRouterLanSettings2') { r.lan = take(Object.keys(r.lan)); r.gone = true; q.socket.destroy(); return; }
    if (a === 'SetDeviceSettings') { r.name = value(b, 'DeviceName'); r.password = value(b, 'AdminPassword'); r.busy = 1; return out(a, ''); }
    s.statusCode = 500; s.end('');
  });
  await new Promise<void>((x) => server.listen(0, '127.0.0.1', x)); ip = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());
beforeEach(() => { r = fresh(); });
async function open(password = 'admin') {
  const store = new Store(':memory:'), id = store.addFleet('e2500'), l = new Linksys(store, async () => '02:00:00:00:00:01');
  store.updateFleet(id, { revision: '', ip, notes: '', spare: true }); l.patience = { tries: 8, waitMs: 5 };
  await l.connect(id, password, true, hnapProtocol);
  return { store, id, l };
}
const wifi = { kind: 'wifi', radio: 'RADIO_5GHz', on: true, ssid: 'Cisco00001-5', password: '', security: 'WPA2-PSK', channel: 0 } as const;

test('an old Cisco router is recognised, and other brands are not mistaken for one', () => {
  const page = (v: string, m: string) => `<Envelope><Body><GetDeviceSettingsResponse xmlns="http://purenetworks.com/HNAP1/"><VendorName>${v}</VendorName><ModelName>${m}</ModelName><FirmwareVersion>1.0.00 build 12</FirmwareVersion></GetDeviceSettingsResponse></Body></Envelope>`;
  assert.deepEqual(parseHnap(page('Linksys', 'E2500')), { model: 'E2500', firmware: '1.0.00 build 12', method: 'Linksys HNAP' });
  assert.equal(parseHnap(page('D-Link', 'DIR-615'))!.method, 'HNAP description'); assert.equal(parseHnap('<html>login</html>'), undefined);
  assert.deepEqual(blocks('<a:x>1</a:x><x/><x y="2">3</x>', 'x'), ['1', '', '3']); assert.equal(value('<k>a &amp;&lt;&#65;</k>', 'k'), 'a &<A');
});
test('signs in, shows the settings without passwords, and refuses a wrong password', async () => {
  const { l, id } = await open(), v = l.view(id)!;
  assert.deepEqual([v.model, v.firmware, v.lan, v.dhcp, v.extend, v.guest], ['E2500', '1.0.00 build 12', '192.168.1.1', true, true, undefined]);
  assert.deepEqual(v.radios.map((x) => [x.band, x.ssid, x.hasKey, x.channels, x.choices.map((c) => c.label)]), [['2.4GHz', 'Cisco00001', true, [1, 6, 11], ['WPA2']], ['5GHz', 'Cisco00001-5', true, [36, 40], ['WPA2']]]);
  assert.deepEqual(v.devices.map((d) => d.name), ['Laptop']);
  assert.doesNotMatch(JSON.stringify(v), /wifi|old &|"admin"/);
  await assert.rejects(open('nope'), /did not accept/);
});
test('a new name changes the name only, and the way back restores everything', async () => {
  const { l, id } = await open(), was = structuredClone(r.radios);
  await l.change(id, { ...wifi, ssid: 'Tom & Ann <5>' });
  assert.deepEqual(r.sets, ['SetWLanRadioSettings']); assert.equal(r.radios['RADIO_5GHz']!.radio.SSID, 'Tom & Ann <5>');
  assert.deepEqual({ ...r.radios['RADIO_5GHz']!.radio, SSID: 'Cisco00001-5' }, was['RADIO_5GHz']!.radio); assert.deepEqual(r.radios['RADIO_2.4GHz'], was['RADIO_2.4GHz']);
  await l.change(id, { kind: 'restore' }); assert.deepEqual(r.radios, was);
});
test('a password is in place before the network gets its new name', async () => {
  const { l, id } = await open();
  await l.change(id, { ...wifi, ssid: 'Upstairs', password: 'a-long-new-password', channel: 40 });
  assert.deepEqual(r.sets, ['SetWLanRadioSecurity', 'SetWLanRadioSettings']);
  const x = r.radios['RADIO_5GHz']!; assert.deepEqual([x.sec.Key, x.sec.Type, x.sec.KeyRenewal, x.radio.Channel, x.radio.ChannelWidth], ['a-long-new-password', 'WPA2-PSK', '3600', '40', '20']);
});
test('an open network can be secured with WPA2, never opened or weakened', async () => {
  r.radios['RADIO_5GHz']!.sec = { ...r.radios['RADIO_5GHz']!.sec, Enabled: 'false', Type: '', Encryption: '', Key: '' };
  const { l, id } = await open();
  assert.equal(l.view(id)!.radios[1]!.security, 'None');
  await assert.rejects(l.change(id, wifi), /12 to 63/);
  await l.change(id, { ...wifi, password: 'a-long-new-password' });
  assert.deepEqual([r.radios['RADIO_5GHz']!.sec.Enabled, r.radios['RADIO_5GHz']!.sec.Encryption], ['true', 'AES']);
  r.sets = [];
  for (const [x, why] of [[{ security: 'None' }, /security/], [{ security: 'WEP-OPEN' }, /security/], [{ channel: 3 }, /channel/], [{ password: 'short' }, /12 to 63/], [{ ssid: '' }, /name/], [{}, /Nothing was changed/]] as const) await assert.rejects(l.change(id, { ...wifi, ...x }), why);
  await assert.rejects(l.change(id, { kind: 'guest', on: true, ssid: 'x', password: '' }), /cannot change this/);
  assert.deepEqual(r.sets, []);
});
test('a refused change is reported with its reason, and offers no way back that is not needed', async () => {
  const { l, id } = await open(); r.refuse = 'SetWLanRadioSettings';
  await assert.rejects(l.change(id, { ...wifi, ssid: 'New' }), /ERROR_BAD_CHANNEL/); assert.equal(l.view(id)!.undo, undefined);
});
test('it becomes an extender with a free address, without giving out addresses', async () => {
  const { l, id, store } = await open();
  for (const bad of ['8.8.8.8', '192.168.77.1', '192.168.77.0', '192.168.77.255', 'x', '']) await assert.rejects(l.change(id, { kind: 'extend', ip: bad }), /free address/);
  assert.deepEqual(r.sets, []);
  assert.match((await l.change(id, { kind: 'extend', ip: '192.168.77.250' })).message, /LAN port of your main router/);
  assert.deepEqual([r.lan.RouterIPAddress, r.lan.RouterSubnetMask, r.lan.DHCPServerEnabled, r.lan.LeaseTime], ['192.168.77.250', '255.255.255.0', 'false', '1440']);
  assert.equal(store.fleet()[0]!.ip, '192.168.77.250'); assert.equal(l.view(id), undefined);
});
test('a new router password keeps the router\'s name', async () => {
  const { l, id } = await open(); await l.setPassword(id, 'a-new-router-password');
  assert.deepEqual([r.password, r.name], ['a-new-router-password', 'Cisco00001']);
});
