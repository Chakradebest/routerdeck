import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readdirSync, readFileSync } from 'node:fs';
import { Store } from '../server/store.ts';
import { Engine } from '../server/engine.ts';
import { createApp } from '../server/http.ts';
import { assertHost, assertInspectable, isPrivateIPv4 } from '../server/safety.ts';
import { identify } from '../server/inspect.ts';
import { buildReport } from '../server/report.ts';

const TOKEN = 'test-token', PORT = 47991;
const store = new Store(':memory:');
const engine = new Engine(store);
let server: Server;
before(() => new Promise<void>((r) => { server = createApp({ store, engine, token: TOKEN, port: () => PORT, webRoot: 'C:\\nowhere', onShutdown: () => undefined }).listen(PORT, '127.0.0.1', r); }));
after(() => { server.close(); server.closeAllConnections(); });

const call = (path: string, init: RequestInit = {}) => fetch(`http://127.0.0.1:${PORT}${path}`, { redirect: 'manual', ...init, headers: { cookie: `rd=${TOKEN}`, 'x-routerdeck': '1', ...init.headers } });

test('rejects requests without the session, with a foreign host, or without the write header', async () => {
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/api/state`)).status, 401);
  assert.equal((await call('/login?t=wrong')).status, 401);
  assert.equal((await call(`/login?t=${TOKEN}`)).status, 302);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/api/notices/read`, { method: 'POST', headers: { cookie: `rd=${TOKEN}` } })).status, 403);
  const status = await new Promise((r) => request({ port: PORT, host: '127.0.0.1', path: '/api/state', headers: { host: 'evil.example', cookie: `rd=${TOKEN}` } }, (x) => { x.resume(); r(x.statusCode); }).end());
  assert.equal(status, 403);
});

test('does not serve files outside the web folder', async () => {
  assert.equal((await call('/..%5c..%5cpackage.json')).status, 404);
  assert.equal((await call('/%2e%2e/package.json')).status, 404);
});

test('protected routers and anything unknown, ambiguous or public are refused', () => {
  const n = (ip: string, mac: string) => ({ ip, mac });
  const ctx = { neighbours: [n('192.168.1.1', 'AA-00-00-00-00-01'), n('192.168.1.5', 'AC-00-00-00-00-13'), n('192.168.1.6', 'ae:00:00:00:77:06'), n('192.168.1.7', 'aa:00:00:01:00:01'), n('192.168.1.7', 'aa:00:00:02:00:01')], gateways: ['192.168.1.1', '192.168.1.6'], protectedMacs: ['aa:00:00:00:00:01', 'ac:00:00:00:00:10'], spare: true };
  // .1 is protected, .5 is another port of a protected router, .7 is claimed by two devices
  for (const ip of ['192.168.1.1', '192.168.1.5', '192.168.1.7', '192.168.1.99', '8.8.8.8', '127.0.0.1', '']) assert.throws(() => assertInspectable(ip, ctx), ip);
  assert.equal(assertInspectable('192.168.1.6', ctx), 'ae:00:00:00:77:06');
  assert.throws(() => assertInspectable('192.168.1.6', { ...ctx, spare: false }), /gateway for this PC/);
  assert.throws(() => assertInspectable('192.168.1.6', { ...ctx, protectedMacs: [] }), /main network once first/);
  assert.throws(() => assertInspectable('192.168.1.6', { ...ctx, pairedMac: 'aa:bb:cc:00:00:01' }), /different device/);
  assert.equal(isPrivateIPv4('172.32.0.1'), false);
});

test('diagnostic targets cannot carry options or shell syntax', async () => {
  for (const bad of ['-t', 'a b', 'a;b', 'a&b', '$(x)', '', '/?']) assert.throws(() => assertHost(bad), bad);
  assert.equal((await call('/api/diagnose', { method: 'POST', body: JSON.stringify({ kind: 'ping', host: '-t 1.1.1.1' }) })).status, 400);
});

const E2500 = store.addFleet('e2500'), R8000 = store.addFleet('r8000');
test('hardware records are validated', async () => {
  const put = (b: object) => call(`/api/fleet/${E2500}`, { method: 'PUT', body: JSON.stringify(b) });
  assert.equal((await put({ revision: 'v9' })).status, 400);
  assert.equal((await put({ revision: 'v3', ip: '8.8.8.8' })).status, 400);
  assert.equal((await put({ revision: 'v3', ip: '192.168.1.7' })).status, 200);
  assert.equal(store.fleet().find((f) => f.id === E2500)!.revision, 'v3');
});

test('backups need a verified revision and come back byte for byte', async () => {
  const data = Buffer.from([0, 255, 13, 10, 128]);
  assert.equal((await call(`/api/fleet/${R8000}/backup?name=x.cfg`, { method: 'POST', body: data })).status, 400);
  assert.equal((await call(`/api/fleet/${E2500}/backup?name=x.cfg&firmware=3.0.05`, { method: 'POST', body: data })).status, 200);
  const [b] = store.backups();
  assert.equal(b!.revision, 'v3');
  assert.deepEqual(Buffer.from(await (await call(`/api/backups/${b!.id}`)).arrayBuffer()), data);
  assert.equal((await call(`/api/backups/${b!.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await call(`/api/backups/${b!.id}`)).status, 404);
});

test('bandwidth ignores counter resets, gaps and other adapters', () => {
  engine.network = { interfaceAlias: 'Wi-Fi' } as Engine['network'];
  engine.onCounter('Wi-Fi', 1000, 1000, 10_000);
  engine.onCounter('VPN', 9e9, 9e9, 12_000);
  assert.equal(engine.rate, undefined);
  engine.onCounter('Wi-Fi', 6000, 2000, 15_000);
  assert.deepEqual(engine.rate, { rx: 8000, tx: 1600 });
  engine.onCounter('Wi-Fi', 10, 10, 20_000);
  assert.deepEqual(engine.rate, { rx: 8000, tx: 1600 });
  engine.network = undefined;
});

test('devices are announced as new only after a full scan set the baseline', () => {
  const s = new Store(':memory:'), e = new Engine(s), info = { dns: ['127.0.0.1'] } as unknown as NonNullable<Engine['network']>;
  e.recordDevices([{ mac: 'aa:00:00:00:00:01', ip: '192.168.1.2', online: true, iface: '1' }], info);
  assert.equal(s.notices().length, 0);
  s.setSetting('baseline', true);
  e.recordDevices([{ mac: 'aa:00:00:00:00:01', ip: '192.168.1.2', online: true, iface: '1' }, { mac: 'aa:00:00:00:00:02', ip: '192.168.1.3', online: true, iface: '1' }], info);
  assert.deepEqual(s.notices().map((n) => n.detail), ['192.168.1.3 (aa:00:00:00:00:02)']);
});

test('a redacted report contains no names or addresses', () => {
  store.seeDevice('aa:bb:cc:dd:ee:ff', '192.168.1.44', true);
  store.labelDevice('aa:bb:cc:dd:ee:ff', 'Secret laptop');
  engine.wifi = { name: 'Wi-Fi', state: 'connected', ssid: 'SecretNet', authentication: 'WPA2-Personal' };
  engine.aps = [{ ssid: 'SecretNet', bssid: 'aa:bb:cc:00:00:01', authentication: 'Open', encryption: 'None', signalPct: 50, radio: '', band: '5 GHz', channel: 36 }];
  assert.match(buildReport(engine.state(), false), /SecretNet[\s\S]*Secret laptop/);
  const r = buildReport(engine.state(), true);
  assert.doesNotMatch(r, /Secret|192\.168|aa:bb/i);
});

test('identifies simulated Netgear and Linksys devices', async () => {
  const mock = (path: string, reply: string) => new Promise<{ url: string; s: Server }>((r) => {
    const s = createServer((q, x) => { if (q.url === path) x.end(reply); else { x.statusCode = 404; x.end(); } }).listen(0, '127.0.0.1', () => r({ url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, s }));
  });
  const n = await mock('/currentsetting.htm', 'Firmware=V1.0.4.84\r\nModel=R8000\r\n');
  const l = await mock('/JNAP/', '{"result":"OK","output":{"modelNumber":"EA6900","hardwareVersion":"1"}}');
  const u = await mock('/', '<title>Router</title>');
  try {
    assert.equal((await identify(n.url))?.model, 'R8000');
    assert.equal((await identify(l.url))?.revision, '1');
    assert.equal(await identify(u.url), undefined);
  } finally { for (const x of [n, l, u]) { x.s.close(); x.s.closeAllConnections(); } }
});

test('charts keep peaks and count lost replies in every bucket', () => {
  const s = new Store(':memory:'), add = s.db.prepare('INSERT INTO ping VALUES(?,?,?)');
  for (let i = 0; i < 5000; i++) add.run(i * 1000, 'internet', i === 2501 ? null : i === 2502 ? 900 : 5);
  const c = s.pingChart('internet', 0, 10_000);
  assert.equal(c.length, 500);
  assert.deepEqual(c.filter((r) => r.lost > 0 || r.ms! > 5), [{ ts: 2_500_000, ms: 900, lost: 1 }].map((r) => Object.assign(Object.create(null), r)));
  assert.ok(c.every((r) => r.ms !== null));
});

test('only the Linksys module signs in to original firmware, and it can only change what it shows', () => {
  const set = [...new Set(readFileSync('server/linksys.ts', 'utf8').match(/'[a-z]+\/(?!Get|GetDevices)[A-Z]\w+'/g))].sort();
  assert.deepEqual(set, ["'core/Reboot'", "'core/SetAdminPassword'", "'core/SetAdminPassword2'", "'guestnetwork/SetGuestRadioSettings'", "'wirelessap/SetRadioSettings'"]);
  const old = readFileSync('server/hnap.ts', 'utf8');
  assert.deepEqual([...new Set(old.match(/'(Set\w+|Reboot|Restore\w+|\w*Upload|Add\w+|Delete\w+|Reset\w+)'/g))].sort(), ["'Reboot'", "'SetDeviceSettings'", "'SetRouterLanSettings2'", "'SetWLanRadioSecurity'", "'SetWLanRadioSettings'"]);
  const src = readdirSync('server', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && f !== 'linksys.ts' && f !== 'hnap.ts').map((f) => readFileSync(`server/${f}`, 'utf8')).join('\n');
  assert.doesNotMatch(src, /\bauthorization\b|x-jnap-authorization|jnap\/[a-z/]*Set[A-Z]|\/apply\.cgi/i);
});
