/**
 * Runs against a real OpenWrt system and changes its settings. Never point it at a router you rely on.
 * ROUTERDECK_TEST_ROUTER=address ROUTERDECK_TEST_PASSWORD=... ROUTERDECK_TEST_MOVE=second free address
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Resolver } from 'node:dns/promises';
import { Store } from '../server/store.ts';
import { Engine } from '../server/engine.ts';
import { OpenWrtClient } from '../server/openwrt.ts';
import { openTls, fingerprintOf } from '../server/openwrt.ts';

const ip = process.env.ROUTERDECK_TEST_ROUTER ?? '', password = process.env.ROUTERDECK_TEST_PASSWORD ?? '', move = process.env.ROUTERDECK_TEST_MOVE ?? '';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('live router', { skip: ip ? false : 'ROUTERDECK_TEST_ROUTER is not set', timeout: 900_000 }, async (t) => {
  const store = new Store(':memory:'), engine = new Engine(store), m = engine.managed;
  await engine.refreshNetwork();
  assert.ok(engine.protectedMacs().length > 0, 'the main router must be known first');
  const until = async (phase: string, seconds = 60) => { for (let i = 0; i < seconds * 2; i++) { if (m.pending?.phase === phase) return; await wait(500); } assert.fail(`stuck in ${m.pending?.phase}: ${m.pending?.message}`); };
  const apply = async (kind: string, params: object, seconds?: number) => { const p = await m.plan('other', kind, params as Record<string, unknown>); await m.apply(p.planId, seconds); return p; };
  const view = () => m.view('other')!;
  const tls = await openTls(ip, 443), raw = new OpenWrtClient(ip, fingerprintOf(tls)); tls.destroy(); await raw.login(password);

  await t.test('refuses without confirmation, with a wrong password and under the wrong name', async () => {
    store.updateFleet('other', { revision: '', ip, notes: '', spare: false });
    await assert.rejects(m.connect('other', password, false), /spare router/);
    store.updateFleet('other', { revision: '', ip, notes: '', spare: true });
    await assert.rejects(m.connect('other', 'wrong-password', false), /Wrong password/);
    store.updateFleet('r8000', { revision: 'R8000', ip, notes: '', spare: true });
    await assert.rejects(m.connect('r8000', password, false), /not Netgear/);
    store.updateFleet('other', { revision: '', ip: engine.network!.gateway, notes: '', spare: true });
    await assert.rejects(m.connect('other', password, false), /protected router/);
    store.updateFleet('other', { revision: '', ip, notes: '', spare: true });
  });
  await t.test('connects, encrypted, and identifies the device', async () => {
    await m.connect('other', password, false);
    assert.equal(view().encrypted, true);
    assert.match(view().board.release, /OpenWrt/);
    const r = await engine.inspectFleet('other');
    assert.match(r.detected?.model ?? '', /OpenWrt|LuCI/i);
  });
  await t.test('a changed certificate is refused before anything is sent', async () => {
    await assert.rejects(new OpenWrtClient(ip, 'AA:BB').login(password), /certificate changed/);
  });
  await t.test('starts from known settings', async () => {
    if (view().dnsFilter !== 'off') { await apply('dns-filter', { provider: 'off' }); await until('waiting'); await m.keep(); }
    if (view().networks[0]?.ssid === 'RD Lab') { await apply('wifi', { section: view().networks[0]!.section, ssid: 'Before', encryption: 'psk2', channel: '1' }); await until('waiting'); await m.keep(); }
  });
  await t.test('DNS filtering really blocks an ad host once kept', async () => {
    await apply('dns-filter', { provider: 'adguard' }); await until('waiting'); await m.keep();
    assert.equal(view().dnsFilter, 'adguard');
    const r = new Resolver({ timeout: 4000 }); r.setServers([ip]);
    assert.deepEqual(await r.resolve4('doubleclick.net'), ['0.0.0.0']);
    assert.notDeepEqual(await r.resolve4('example.com'), ['0.0.0.0']);
    assert.ok(store.backups()[0]!.size > 500);
  });
  await t.test('an unconfirmed change is undone by the router itself', async () => {
    await apply('dns-filter', { provider: 'off' }, 20); await until('waiting');
    assert.equal((await raw.config('dhcp'))!.lan !== undefined, true);
    await until('undone', 90);
    assert.equal(view().dnsFilter, 'adguard');
    // Read with an unrelated session, which cannot see leftovers of the change
    const other = await raw.fork(); assert.match(JSON.stringify(await other.config('dhcp')), /94\.140\.14\.14/); await other.logout();
  });
  await t.test('a declined change is undone by the router', async () => {
    await apply('dns-filter', { provider: 'quad9' }, 20); await until('waiting'); m.undo(); await assert.rejects(m.keep()); await until('undone', 90);
    assert.equal(view().dnsFilter, 'adguard');
  });
  await t.test('an undone change does not come back with the next one', async () => {
    const p = await apply('mode', { mode: 'switch' }, 20); assert.ok(p.diff.length > 0); await until('waiting'); await m.keep();
    assert.deepEqual([view().mode, view().dnsFilter], ['switch', 'adguard']);
    await apply('mode', { mode: 'router' }); await until('waiting'); await m.keep();
  });
  await t.test('settings changed elsewhere cancel the change', async () => {
    await wait(8000);
    const p = await m.plan('other', 'dns-filter', { provider: 'off' });
    await raw.call('uci', 'set', { config: 'dhcp', section: 'lan', values: { limit: '149' } }); await raw.call('uci', 'apply', { rollback: false }); await wait(3000);
    await assert.rejects(m.apply(p.planId), /changed since you reviewed/);
    await raw.call('uci', 'set', { config: 'dhcp', section: 'lan', values: { limit: '150' } }); await raw.call('uci', 'apply', { rollback: false }); await wait(2000);
  });
  await t.test('Wi-Fi settings change, and the password stays out of the view and history', async () => {
    const n = view().networks[0]!;
    await apply('wifi', { section: n.section, ssid: 'RD Lab', key: 'live-test-secret-1', encryption: 'psk2', channel: '6', country: 'NL', enabled: true }); await until('waiting'); await m.keep();
    assert.equal(view().networks[0]!.ssid, 'RD Lab');
    assert.equal(view().radios[0]!.channel, '6');
    assert.doesNotMatch(JSON.stringify([engine.state(), store.db.prepare('SELECT * FROM change').all()]), /live-test-secret/);
    await wait(8000);
    const st = await raw.call<Record<string, { up: boolean }>>('luci-rpc', 'getWirelessDevices');
    assert.equal(st[n.radio]!.up, true);
  });
  await t.test('guest network comes up and is removed cleanly', async () => {
    await apply('guest', { radio: view().radios[0]!.section, ssid: 'RD Guest', key: 'guest-secret-12' }); await until('waiting'); await m.keep(); await wait(5000); await m.refresh('other');
    assert.ok(view().interfaces.some((i) => i.name === 'rdguest' && i.up));
    await apply('guest', { enabled: false }); await until('waiting'); await m.keep();
    assert.doesNotMatch(JSON.stringify([await raw.config('network'), await raw.config('firewall'), await raw.config('wireless'), await raw.config('dhcp')]), /rdguest|rd_guest/);
  });
  await t.test('WireGuard interface comes up and is removed cleanly', async () => {
    const k = (c: string) => Buffer.alloc(32, c).toString('base64');
    await apply('vpn', { config: `[Interface]\nPrivateKey = ${k('a')}\nAddress = 10.66.0.2/32\n[Peer]\nPublicKey = ${k('b')}\nAllowedIPs = 10.66.0.0/24\nEndpoint = 192.0.2.1:51820` }); await until('waiting'); await m.keep(); await wait(4000); await m.refresh('other');
    assert.equal(view().vpn?.up, true);
    assert.ok(!JSON.stringify(engine.state()).includes(k('a')));
    await apply('vpn', { enabled: false }); await until('waiting'); await m.keep();
    assert.equal(view().vpn, undefined);
  });
  await t.test('review spots an opened firewall and the fix closes it', async () => {
    const [id] = Object.entries((await raw.config('firewall'))!).find(([, z]) => z.name === 'wan')!;
    await raw.call('uci', 'set', { config: 'firewall', section: id, values: { input: 'ACCEPT' } }); await raw.call('uci', 'apply', { rollback: false }); await wait(3000); await m.refresh('other');
    const f = view().review.find((x) => x.id === 'wan-open')!;
    assert.equal(f.severity, 'critical');
    await apply(f.fix!.kind, f.fix!.params); await until('waiting'); await m.keep();
    assert.equal(view().review.find((x) => x.id === 'wan-open')!.severity, 'good');
  });
  await t.test('a change that cuts the PC off is undone by the router', async () => {
    await apply('mode', { mode: 'ap', address: '10.99.0.1' }, 25); await until('unreachable', 40); await until('undone', 120);
    assert.equal(view().mode, 'router');
    assert.equal(view().lan, ip);
  });
  await t.test('access point mode at a new address, and back', { skip: move ? false : 'no second address' }, async () => {
    await apply('mode', { mode: 'ap', address: move }); await until('waiting', 80); await m.keep();
    assert.deepEqual([view().mode, view().lan, store.fleet().find((f) => f.id === 'other')!.ip], ['ap', move, move]);
    await apply('mode', { mode: 'router', address: ip }); await until('waiting', 80); await m.keep();
    assert.deepEqual([view().mode, view().lan], ['router', ip]);
  });
  await raw.logout(); await m.disconnect('other');
  await wait(1500);
  // Hundreds of calls were made. One pooled connection from identification may remain and expires by itself.
  assert.ok(process.getActiveResourcesInfo().filter((r) => /TLS|TCPSocket|TCPConnect/.test(r)).length <= 1);
});
