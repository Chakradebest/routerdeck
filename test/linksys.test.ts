import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { Linksys, plan } from '../server/linksys.ts';
import { whereIsSpare } from '../server/safety.ts';
import { Store } from '../server/store.ts';
import { journey, runsOpenWrt } from '../web/src/journey.ts';

// A pretend Linksys router with the answers their own app documents.
const KEY = 'old-wifi-password', radio = (radioID: string, band: string, ssid: string, channels: number[]) => ({ radioID, band, bssid: '02:00:00:00:00:01', supportedModes: ['802.11mixed'], supportedChannelsForChannelWidths: [{ channelWidth: 'Auto', channels: [0, ...channels] }], supportedSecurityTypes: ['None', 'WEP', 'WPA2-Personal', 'WPA-Mixed-Personal'], settings: { isEnabled: true, mode: '802.11mixed', ssid, broadcastSSID: true, channelWidth: 'Auto', channel: 0, security: 'WPA2-Personal', wpaPersonalSettings: { passphrase: KEY } } });
const fresh = () => ({ password: 'admin', radios: [radio('RADIO_2.4GHz', '2.4GHz', 'Linksys', [1, 6, 11]), radio('RADIO_5GHz', '5GHz', 'Linksys_5G', [36, 40])], guest: { isGuestNetworkACaptivePortal: true, isGuestNetworkEnabled: false, maxSimultaneousGuests: 5, radios: [{ radioID: 'RADIO_2.4GHz', isEnabled: false, broadcastGuestSSID: true, guestSSID: 'Linksys-guest', guestPassword: 'BeMyGuest', canEnableRadio: true }] }, silent: 0, ignore: false, drop: false, noGuest: false, log: [] as string[], sent: [] as Record<string, any>[] });
let r = fresh(), server: Server, ip = '';
before(async () => {
  server = createServer(async (q, s) => {
    let text = ''; for await (const c of q) text += c;
    if (r.silent > 0) { r.silent--; q.socket.destroy(); return; }
    const action = String(q.headers['x-jnap-action']).replace('http://linksys.com/jnap/', ''), b = JSON.parse(text), ok = (output = {}) => s.end(JSON.stringify({ result: 'OK', output })), bad = (result: string) => s.end(JSON.stringify({ result }));
    r.log.push(action);
    if (action === 'core/GetDeviceInfo') return ok({ manufacturer: 'Linksys LLC', modelNumber: 'EA6900', hardwareVersion: '1', firmwareVersion: '1.1.42.161129', services: ['http://linksys.com/jnap/core/Core', 'http://linksys.com/jnap/core/Core2'] });
    if (q.headers['x-jnap-authorization'] !== `Basic ${Buffer.from(`admin:${r.password}`).toString('base64')}`) return bad('_ErrorUnauthorized');
    if (action === 'wirelessap/GetRadioInfo') return ok({ isBandSteeringSupported: false, radios: r.radios });
    if (action.startsWith('guestnetwork/') && r.noGuest) return bad('_ErrorUnknownAction');
    if (action === 'guestnetwork/GetGuestRadioSettings') return ok(r.guest);
    if (action === 'router/GetLANSettings') return ok({ ipAddress: '192.168.1.1', isDHCPEnabled: true });
    if (action === 'devicelist/GetDevices') return ok({ devices: [{ friendlyName: 'Laptop', connections: [{ ipAddress: '192.168.1.120', macAddress: '02:AA:00:00:00:01' }] }, { friendlyName: 'Gone', connections: [] }] });
    if (action === 'wirelessap/SetRadioSettings') { r.sent.push(b); if (!r.ignore) for (const x of b.radios) r.radios.find((y) => y.radioID === x.radioID)!.settings = x.settings; if (r.drop) { r.silent = 2; q.socket.destroy(); return; } return ok(); }
    if (action === 'guestnetwork/SetGuestRadioSettings') { r.sent.push(b); r.guest = { ...r.guest, ...b }; return ok(); }
    if (action === 'core/SetAdminPassword2') { r.password = b.adminPassword; return ok(); }
    return bad('_ErrorUnknownAction');
  });
  await new Promise<void>((x) => server.listen(0, '127.0.0.1', x)); ip = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());
beforeEach(() => { r = fresh(); });

async function open(password = 'admin', guard = async () => '02:00:00:00:00:01') {
  const store = new Store(':memory:'), id = store.addFleet('ea6900'), l = new Linksys(store, guard);
  store.updateFleet(id, { revision: '', ip, notes: '', spare: true }); l.patience = { tries: 6, waitMs: 5 };
  await l.connect(id, password, true);
  return { store, id, l };
}
const wifi = { kind: 'wifi', radio: 'RADIO_5GHz', on: true, ssid: 'Upstairs', password: '', security: 'WPA2-Personal', channel: 36 } as const;

test('signs in, shows the settings, and never shows a password', async () => {
  const { l, id } = await open(), v = l.view(id)!;
  assert.deepEqual([v.model, v.hardware, v.radios.map((x) => x.ssid), v.devices.length, v.dhcp, v.guest?.encrypted], ['EA6900', '1', ['Linksys', 'Linksys_5G'], 1, true, false]);
  assert.deepEqual(v.radios[1]!.channels, [36, 40]);
  assert.deepEqual(v.radios[0]!.choices.map((c) => c.id), ['WPA2-Personal']);
  await l.change(id, wifi);
  assert.doesNotMatch(JSON.stringify(l.view(id)), /old-wifi-password|BeMyGuest|"admin"|passphrase/);
});
test('a wrong password, a missing consent, a protected router and another model are refused', async () => {
  await assert.rejects(open('wrong-one'), /did not accept/);
  assert.equal(r.log.filter((x) => x === 'wirelessap/GetRadioInfo').length, 1, 'a wrong password is tried once only');
  r = fresh(); await assert.rejects(open('admin', async () => { throw new Error('protected'); }), /protected/);
  assert.deepEqual(r.log, [], 'nothing is sent to a protected router');
  const store = new Store(':memory:'), l = new Linksys(store, async () => 'x'), id = store.addFleet('eq:Linksys|EA7500'); store.updateFleet(id, { revision: '', ip, notes: '', spare: true });
  await assert.rejects(l.connect(id, 'admin', false), /Confirm/);
  await assert.rejects(l.connect(id, 'admin', true), /says it is "EA6900"/);
});
test('a Wi-Fi change keeps everything else, survives a dropped connection, and can be put back', async () => {
  const { l, id } = await open(); r.drop = true;
  assert.match((await l.change(id, wifi)).message, /confirms/);
  assert.equal(r.sent[0]!.radios.length, 1, 'the other radio is not touched');
  assert.deepEqual(r.sent[0]!.radios[0].settings, { ...fresh().radios[1]!.settings, ssid: 'Upstairs', channel: 36 });
  await l.change(id, { kind: 'restore' });
  assert.deepEqual(r.radios, fresh().radios);
  assert.equal(l.view(id)!.undo, undefined);
  await assert.rejects(l.change(id, { kind: 'restore' }), /nothing to put back/);
});
test('success is not claimed when the router does not show the change', async () => {
  const { l, id } = await open(); r.ignore = true;
  await assert.rejects(l.change(id, wifi), /did not confirm/);
  assert.ok(l.view(id)!.undo, 'the way back stays');
});
test('weak or impossible settings are refused before anything is sent', async () => {
  const { l, id } = await open();
  for (const [x, why] of [[{ ssid: '' }, /name/], [{ ssid: 'x'.repeat(33) }, /name/], [{ password: 'short' }, /12 to 63/], [{ security: 'None' }, /security/], [{ security: 'WPA3-Personal' }, /security/], [{ channel: 6 }, /channel/], [{ radio: 'nope' }, /radio/]] as const) await assert.rejects(l.change(id, { ...wifi, ...x }), why);
  assert.equal(r.sent.length, 0);
});
test('a guest network, a new router password, and firmware without guests', async () => {
  const { l, id } = await open();
  await assert.rejects(l.change(id, { kind: 'guest', on: true, ssid: 'Linksys', password: '' }), /another name/);
  await l.change(id, { kind: 'guest', on: true, ssid: 'Visitors', password: 'Welcome2026' });
  assert.deepEqual([r.guest.isGuestNetworkEnabled, r.guest.radios[0]!.guestSSID, r.guest.radios[0]!.guestPassword, 'canEnableRadio' in r.sent[0]!.radios[0]], [true, 'Visitors', 'Welcome2026', false]);
  await assert.rejects(l.setPassword(id, 'short'), /10 to 64/);
  await l.setPassword(id, 'a-new-router-password'); assert.equal(r.password, 'a-new-router-password');
  await l.refresh(id); assert.equal(l.view(id)!.error, undefined);
  r = fresh(); r.noGuest = true; const o = await open(); assert.equal(o.l.view(o.id)!.guest, undefined);
});
test('an open network can be secured, and its old settings are not mixed in', () => {
  const old = radio('R', '2.4GHz', 'Old', [1]) as any; old.settings = { ...old.settings, security: 'WEP', wepSettings: { key1: 'x' }, wpaPersonalSettings: undefined };
  const s = { radios: [old], devices: [] } as any, c = { kind: 'wifi', radio: 'R', on: true, ssid: 'Old', password: '', security: 'WPA2-Personal', channel: 0 } as const;
  assert.throws(() => plan(s, c), /12 to 63/);
  const sent = (plan(s, { ...c, password: 'a-long-new-password' }).steps[0]!.body as any).radios[0].settings;
  assert.equal(sent.wepSettings, undefined); assert.equal(sent.wpaPersonalSettings.passphrase, 'a-long-new-password');
});
test('a router with Linksys firmware goes straight to signing in', () => {
  const f = { model: 'ea6900', ip: '192.168.1.1', mac: 'x', revision: '', revisions: ['v1.0'], kind: 'router', control: 'web', detected: { model: 'EA6900', method: 'Linksys JNAP GetDeviceInfo', at: 0 } } as any;
  assert.equal(runsOpenWrt(f), false);
  assert.deepEqual(journey(f).map((x) => [x.id, x.done]), [['found', true], ['signin', false]]);
  assert.ok(journey({ ...f, linksys: {} }).every((x) => x.done));
});
test('a spare router is found on the cable first, then through its Wi-Fi, and a protected one never', () => {
  const main = '02:00:00:00:00:50', wifi = { gateway: '192.168.1.1', gatewayMac: '06:11:22:33:44:55', ipv4: '192.168.1.101' }, dead = { address: '', gateway: '', neighbours: [] };
  assert.deepEqual(whereIsSpare({ address: '192.168.77.5', gateway: '192.168.77.1', neighbours: [] }, wifi, [main]), { ip: '192.168.77.1', over: 'cable', address: '192.168.77.5' });
  assert.deepEqual(whereIsSpare(dead, wifi, [main]), { ip: '192.168.1.1', over: 'wifi', address: '192.168.1.101' });
  assert.deepEqual(whereIsSpare(undefined, wifi, [main]), { ip: '192.168.1.1', over: 'wifi', address: '192.168.1.101' });
  assert.deepEqual(whereIsSpare(dead, { ...wifi, gatewayMac: main }, [main]), { reason: 'address' });
  assert.deepEqual(whereIsSpare(undefined, { ...wifi, gatewayMac: '02:00:00:00:00:52' }, [main]), { reason: 'cable' }, 'a radio of the main router');
  assert.deepEqual(whereIsSpare(undefined, wifi, []), { reason: 'cable' }, 'nothing before the main router is known');
});
