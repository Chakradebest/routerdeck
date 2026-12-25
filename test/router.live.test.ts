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

test('live router', { skip: ip ? false : 'ROUTERDECK_TEST_ROUTER is not set', timeout: 1_150_000 }, async (t) => {
  const store = new Store(':memory:'), engine = new Engine(store), m = engine.managed;
  const id = store.addFleet('other'), wrong = store.addFleet('r8000');
  await engine.refreshNetwork();
  assert.ok(engine.protectedMacs().length > 0, 'the main router must be known first');
  const until = async (phase: string, seconds = 60) => { for (let i = 0; i < seconds * 2; i++) { if (m.pending?.phase === phase) return; await wait(500); } assert.fail(`stuck in ${m.pending?.phase}: ${m.pending?.message}`); };
  const online = async () => { const r = new Resolver({ timeout: 3000 }); r.setServers([ip]); for (let i = 0; i < 20; i++) { if (await r.resolve4('example.com').then(() => true, () => false)) return; await wait(1500); } assert.fail('the router lost its internet'); };
  const checked = async (seconds = 40) => { for (let i = 0; i < seconds * 2; i++) { if (m.pending?.check?.ok) return m.pending.check.text; await wait(500); } assert.fail(`check: ${m.pending?.check?.text}`); };
  const apply = async (kind: string, params: object, seconds?: number) => { const p = await m.plan(id, kind, params as Record<string, unknown>); await m.apply(p.planId, seconds); return p; };
  const view = (): NonNullable<ReturnType<typeof m.view>> => m.view(id)!;
  const tls = await openTls(ip, 443), raw = new OpenWrtClient(ip, fingerprintOf(tls)); tls.destroy(); await raw.login(password);

  await t.test('refuses without confirmation, with a wrong password and under the wrong name', async () => {
    store.updateFleet(id, { revision: '', ip, notes: '', spare: false });
    await assert.rejects(m.connect(id, password, false), /spare router/);
    store.updateFleet(id, { revision: '', ip, notes: '', spare: true });
    await assert.rejects(m.connect(id, 'wrong-password', false), /Wrong password/);
    store.updateFleet(wrong, { revision: 'R8000', ip, notes: '', spare: true });
    await assert.rejects(m.connect(wrong, password, false), /not Netgear/);
    store.updateFleet(id, { revision: '', ip: engine.network!.gateway, notes: '', spare: true });
    await assert.rejects(m.connect(id, password, false), /protected router/);
    store.updateFleet(id, { revision: '', ip, notes: '', spare: true });
  });
  await t.test('connects, encrypted, and identifies the device', async () => {
    await m.connect(id, password, false);
    assert.equal(view().encrypted, true);
    assert.match(view().board.release, /OpenWrt/);
    const r = await engine.inspectFleet(id);
    assert.match(r.detected?.model ?? '', /OpenWrt|LuCI/i);
  });
  await t.test('a changed certificate is refused before anything is sent', async () => {
    await assert.rejects(new OpenWrtClient(ip, 'AA:BB').login(password), /certificate changed/);
  });
  await t.test('starts from known settings', async () => {
    if (view().filter?.on || view().filter?.active.length !== 1 || view().filter?.force) { await apply('filters', { categories: ['ads'] }).then(() => until('waiting')).then(() => m.keep()).catch(() => undefined); await apply('filters', { enabled: false }).then(() => until('waiting')).then(() => m.keep()).catch(() => undefined); }
    if (view().shield?.on) { await apply('shield', { enabled: false }); await until('waiting'); await m.keep(); }
    if (view().blocked.length) { await apply('block-sites', { sites: '' }); await until('waiting'); await m.keep(); }
    if (view().dnsFilter !== 'off') { await apply('dns-filter', { provider: 'off' }); await until('waiting'); await m.keep(); }
    if (view().networks[0]?.ssid === 'RD Lab') { await apply('wifi', { section: view().networks[0]!.section, ssid: 'Before', encryption: 'psk2+ccmp', channel: '1' }); await until('waiting'); await m.keep(); }
  });
  await t.test('DNS filtering really blocks an ad host once kept', async () => {
    await apply('dns-filter', { provider: 'adguard' }); await until('waiting'); await m.keep();
    assert.equal(view().dnsFilter, 'adguard');
    const r = new Resolver({ timeout: 4000 }); r.setServers([ip]);
    assert.deepEqual(await r.resolve4('doubleclick.net').catch((e: { code: string }) => (e.code === 'ENOTFOUND' ? ['0.0.0.0'] : [e.code])), ['0.0.0.0']);
    for (let i = 0; ; i++) { const a = await r.resolve4('example.com').catch(() => undefined); if (a) { assert.notDeepEqual(a, ['0.0.0.0']); break; } assert.ok(i < 10, 'normal sites must resolve'); await wait(1000); }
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
    const p = await m.plan(id, 'dns-filter', { provider: 'off' });
    await raw.call('uci', 'set', { config: 'dhcp', section: 'lan', values: { limit: '149' } }); await raw.call('uci', 'apply', { rollback: false }); await wait(3000);
    await assert.rejects(m.apply(p.planId), /changed since you reviewed/);
    await raw.call('uci', 'set', { config: 'dhcp', section: 'lan', values: { limit: '150' } }); await raw.call('uci', 'apply', { rollback: false }); await wait(2000);
  });
  await t.test('Wi-Fi settings change, and the password stays out of the view and history', async () => {
    const n = view().networks[0]!;
    await apply('wifi', { section: n.section, ssid: 'RD Lab', key: 'live-test-secret-1', encryption: 'psk2+ccmp', channel: '6', country: 'NL', enabled: true }); await until('waiting'); await checked(); await m.keep();
    assert.equal(view().networks[0]!.ssid, 'RD Lab');
    assert.equal(view().radios[0]!.channel, '6');
    assert.doesNotMatch(JSON.stringify([engine.state(), store.db.prepare('SELECT * FROM change').all()]), /live-test-secret/);
    await wait(8000);
    const st = await raw.call<Record<string, { up: boolean }>>('luci-rpc', 'getWirelessDevices');
    assert.equal(st[n.radio]!.up, true);
  });
  await t.test('every Wi-Fi security type really goes on air', async () => {
    for (const encryption of ['sae-mixed', 'sae', 'psk-mixed+ccmp', 'owe', 'psk2+ccmp']) {
      await apply('wifi', { section: view().networks[0]!.section, ssid: 'RD Lab', encryption, channel: '6' }); await until('waiting'); await checked(); await m.keep();
      assert.equal(view().networks[0]!.encryption, encryption);
    }
  });
  await t.test('filter switches load real lists and block, and turning them off unblocks', async () => {
    const r = new Resolver({ timeout: 4000 }); r.setServers([ip]);
    const blocked = async (h: string): Promise<boolean> => { try { return (await r.resolve4(h)).every((a) => a === '0.0.0.0'); } catch (e) { return ['ENOTFOUND', 'ENODATA'].includes((e as { code: string }).code); } };
    const settle = async (want: boolean, h: string) => { for (let i = 0; i < 75; i++) { if (await blocked(h) === want) return; await wait(2000); } assert.fail(`${h} blocked should be ${want}`); };
    await apply('filters', { categories: ['ads', 'trackers', 'malware', 'gambling'], safeSearch: true, force: true }); await until('waiting'); await m.keep();
    await settle(true, 'bet365.com'); await settle(true, 'doubleclick.net'); await m.refresh(id); assert.deepEqual(view().filter!.missing, []);
    assert.equal(await blocked('example.com'), false);
    await m.refresh(id); assert.deepEqual(view().filter!.active, ['ads', 'trackers', 'malware', 'gambling']); assert.ok((view().filter!.domains ?? 0) > 10_000);
    await apply('filters', { categories: ['ads'] }); await until('waiting'); await m.keep();
    await settle(false, 'bet365.com'); assert.equal(await blocked('doubleclick.net'), true);
    await m.setAllowed(id, 'doubleclick.net'); await settle(false, 'doubleclick.net'); assert.deepEqual(await m.allowed(id), ['doubleclick.net']);
    await m.setAllowed(id, ''); await settle(true, 'doubleclick.net');
    // An undone filter change must also undo what the router blocks, not just the setting
    await apply('filters', { categories: ['ads', 'gambling'] }, 120); await until('waiting'); await settle(true, 'bet365.com'); m.undo(); await until('undone', 180); await settle(false, 'bet365.com');
    await apply('filters', { enabled: false }); await until('waiting'); await m.keep(); await settle(false, 'doubleclick.net');
  });
  await t.test('my own blocked sites work', async () => {
    const r = new Resolver({ timeout: 4000 }); r.setServers([ip]);
    await apply('block-sites', { sites: 'https://www.example.org/x' }); await until('waiting'); await m.keep();
    const gone = async (want: boolean) => { for (let i = 0; i < 20; i++) { const g = await r.resolve4('example.org').then(() => false, (e: { code: string }) => e.code === 'ENOTFOUND'); if (g === want) return; await wait(2000); } assert.fail(`blocked should be ${want}`); };
    await gone(true); assert.deepEqual(view().blocked, ['example.org']);
    await apply('block-sites', { sites: '' }); await until('waiting'); await m.keep(); await gone(false);
  });
  await t.test('the address shield loads its lists', async () => {
    await apply('shield', { enabled: true }); await until('waiting'); await m.keep();
    for (let i = 0; i < 45 && !((view().shield!.entries ?? 0) > 100); i++) { await wait(3000); await m.refresh(id); }
    assert.ok((view().shield!.entries ?? 0) > 100, JSON.stringify(view().shield));
    await apply('shield', { enabled: false }); await until('waiting'); await m.keep();
  });
  await t.test('the router password changes and the connection carries on', async () => {
    await assert.rejects(m.setPassword(id, 'short')); await m.setPassword(id, 'another-pass-22'); assert.equal(view().error, undefined);
    await assert.rejects(new OpenWrtClient(ip, raw.fingerprint).login(password), /Wrong password/); await m.setPassword(id, password);
  });
  await t.test('guest network comes up and is removed cleanly', async () => {
    await apply('guest', { radio: view().radios[0]!.section, ssid: 'RD Guest', key: 'guest-secret-12' }); await until('waiting'); await m.keep(); await wait(5000); await m.refresh(id);
    assert.ok(view().interfaces.some((i) => i.name === 'rdguest' && i.up));
    await apply('guest', { enabled: false }); await until('waiting'); await m.keep();
    assert.doesNotMatch(JSON.stringify([await raw.config('network'), await raw.config('firewall'), await raw.config('wireless'), await raw.config('dhcp')]), /rdguest|rd_guest/);
  });
  await t.test('WireGuard interface comes up and is removed cleanly', async () => {
    const k = (c: string) => Buffer.alloc(32, c).toString('base64');
    await apply('vpn', { config: `[Interface]\nPrivateKey = ${k('a')}\nAddress = 10.66.0.2/32\n[Peer]\nPublicKey = ${k('b')}\nAllowedIPs = 0.0.0.0/0\nEndpoint = 192.0.2.1:51820` }); await until('waiting'); await m.keep(); await wait(4000); await m.refresh(id);
    assert.equal(view().vpn?.up, true);
    assert.ok(!JSON.stringify(engine.state()).includes(k('a')));
    await apply('vpn', { enabled: false }); await until('waiting'); await m.keep();
    assert.equal(view().vpn, undefined); await online();
  });
  await t.test('review spots an opened firewall and the fix closes it', async () => {
    const [zoneId] = Object.entries((await raw.config('firewall'))!).find(([, z]) => z.name === 'wan')!;
    await raw.call('uci', 'set', { config: 'firewall', section: zoneId, values: { input: 'REJECT' } }); await raw.call('uci', 'apply', { rollback: false }).catch(() => undefined); await wait(2000);
    await raw.call('uci', 'set', { config: 'firewall', section: zoneId, values: { input: 'ACCEPT' } }); await raw.call('uci', 'apply', { rollback: false }); await wait(3000); await m.refresh(id);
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
  await t.test('repeater and extender really join another Wi-Fi', { skip: process.env.ROUTERDECK_TEST_UPLINK ? false : 'ROUTERDECK_TEST_UPLINK is not set' }, async () => {
    const [ssid, key] = process.env.ROUTERDECK_TEST_UPLINK!.split('|') as [string, string], radio = view().radios[1]!.section, base = { radio, ssid, key, encryption: 'psk2+ccmp', country: 'NL' };
    await apply('mode', { mode: 'repeater', ...base, key: 'wrong-password' }, 30); await until('waiting'); await wait(12_000); assert.equal(m.pending!.check!.ok, false); m.undo(); await until('undone', 90); assert.equal(view().mode, 'router');
    await apply('mode', { mode: 'repeater', ...base }); await until('waiting'); assert.match(await checked(70), /got 10\.88\.0\./); await m.keep(); assert.equal(view().mode, 'repeater');
    await apply('wifi-all', { ssid: 'All', key: 'all-radios-secret', encryption: 'psk2+ccmp', country: 'NL', avoid: [1] }); await until('waiting'); await checked(); await m.keep(); assert.equal(view().networks.filter((n) => n.live && !n.uplink && n.ssid.startsWith('All_')).length, 1);
    await apply('mode', { mode: 'extender', ...base }); await until('waiting'); await checked(70); await m.keep(); assert.equal(view().mode, 'extender');
    if (process.env.ROUTERDECK_TEST_PAUSE) await wait(25_000);
    await apply('mode', { mode: 'router' }); await until('waiting'); await m.keep(); assert.equal(view().mode, 'router');
    assert.doesNotMatch(JSON.stringify([await raw.config('network'), await raw.config('wireless'), await raw.config('firewall')]), /rdwwan|rd_uplink|rdrelay|rd_paused/); await online();
  });
  await t.test('access point mode at a new address, and back', { skip: move ? false : 'no second address' }, async () => {
    await apply('mode', { mode: 'ap', address: move }); await until('waiting', 80); await m.keep();
    assert.deepEqual([view().mode, view().lan, store.fleet().find((f) => f.id === id)!.ip], ['ap', move, move]);
    await apply('mode', { mode: 'router', address: ip }); await until('waiting', 80); await m.keep();
    assert.deepEqual([view().mode, view().lan], ['router', ip]);
  });
  await raw.logout(); await m.disconnect(id);
  await wait(1500);
  // Hundreds of calls were made. One pooled connection from identification may remain and expires by itself.
  assert.ok(process.getActiveResourcesInfo().filter((r) => /TLS|TCPSocket|TCPConnect/.test(r)).length <= 1);
});
