import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Engine } from '../server/engine.ts';
import { Store } from '../server/store.ts';
import data from '../server/data/models.json' with { type: 'json' };
import { flat, isThisNetgear, known, pickFiles, searchModels } from '../server/images.ts';

const image = (type: string, name = `openwrt-${type}.bin`) => ({ name, type, sha256: 'a'.repeat(64), size: 5 });
test('every well-known device gets an answer, and only its own versions', () => {
  for (const line of readFileSync('tools/models.txt', 'utf8').split(/\r?\n/).filter(Boolean)) {
    const [brand, list] = line.split('|') as [string, string];
    for (const m of list.split(',').map((x) => x.trim())) {
      const hits = searchModels(`${brand} ${m}`);
      assert.ok(hits.length > 0, `${brand} ${m}`);
      assert.ok(hits.some((h) => flat(h.name).includes(flat(m))), `${brand} ${m} is missing`);
      // Another device may be listed below it, but never one with a file.
      for (const h of hits) if (h.id) assert.ok(flat(h.name).includes(flat(m)), `${m} gave ${h.name}`);
    }
  }
});
test('models with files can be chosen, others say to keep their firmware', () => {
  const named = (q: string) => searchModels(q).map((h) => [h.name, Boolean(h.id)] as const);
  assert.ok(named('EA7500').filter(([, file]) => file).length >= 3);
  assert.deepEqual(named('RT-AX88U'), [['ASUS RT-AX88U', false]]);
  assert.match(searchModels('TL-SG108')[0]!.note, /switch/i);
  assert.match(searchModels('RE705X')[0]!.note, /extender/);
  assert.match(searchModels('eero 6+')[0]!.note, /Keep its own firmware/);
  // R6700 v2 has files. That must not make another version look supported.
  assert.ok(named('R6700').every(([n]) => /v2/i.test(n)));
  assert.deepEqual(searchModels(''), []);
});
test('only files made for this model are offered, and special ones are only counted', () => {
  const p = { profiles: { good: { images: [image('factory'), image('sysupgrade'), image('kernel'), image('preloader.bin'), image('factory', '../bad')] } } };
  const r = pickFiles(p, 'good');
  assert.deepEqual(r.images.map((i) => i.use), ['first', 'upgrade']); assert.equal(r.special, 3);
  assert.deepEqual(pickFiles(p, 'constructor'), { images: [], special: 0 });
});
const files = data.files as [string, string, string, number, string][];
test('automatic installation is limited to tested Netgear models whose Wi-Fi works', () => {
  const auto = files.filter((f) => f[4] === 'a');
  assert.equal(auto.length, 19); assert.equal(files.filter((f) => f[4] === 'p' && f[3] === 0).length, 191);
  // The list in the documentation of nmrpflash 0.9.28.
  const tested = 'D7000 DC112A DNG3700v2 EX2700 EX6100v2 EX6120 EX6150v2 EX8000 R6020 R6080 R6100 R6220 R6400 R6700v2 R6800 R6900v2 R7000 R7000P R8000 R8000P R8500 RAX40 RAX75 RBR40 RBS40 RBR50 RBR50v2 RBS50 SRR60 SRS60 WAX202 WNDR3800 WNDR4300 WNDR4500v3 WNDR4700 WNR3500'.split(' ');
  for (const f of auto) { assert.equal(f[3], 0, f[0]); assert.ok(tested.some((t) => isThisNetgear(f[1], t)), f[0]); }
});
test('a file that costs the Wi-Fi is always marked', () => {
  for (const q of ['E2500 v1', 'E2500 v3', 'Netgear R7000', 'RT-AC68U']) assert.equal(searchModels(q)[0]!.noWifi, true, q);
  assert.equal(searchModels('E2500 v4')[0]!.noWifi, false); assert.equal(searchModels('RE305 v3')[0]!.how, 'page'); assert.equal(searchModels('RE305 v1')[0]!.how, 'special', 'no first file is published for it'); assert.equal(searchModels('Netgear R8000').find((h) => h.id === 'netgear_r8000')!.how, 'auto');
  for (const f of files) assert.ok([0, 1, 2].includes(f[3]) && 'aps'.includes(f[4]), f[0]);
});
test('a router must say exactly the chosen model', () => {
  assert.equal(isThisNetgear('netgear_r6700-v2', 'R6700v2'), true); assert.equal(isThisNetgear('netgear_rbr50', 'RBR50'), true); assert.equal(isThisNetgear('netgear_r6220', 'R6220'), true);
  for (const [id, said] of [['netgear_r6700-v2', 'R6700'], ['netgear_r6700-v2', 'R6700v3'], ['netgear_rbr50', 'RBR50v2'], ['netgear_wndr4300', 'WNDR4300v2'], ['netgear_r6800', 'R6850'], ['netgear_wndr3800', 'WNDR3800CH'], ['netgear_r6220', '']] as const) assert.equal(isThisNetgear(id, said), false, `${id} ${said}`);
  assert.equal(isThisNetgear('netgear_r6220', undefined), false);
});
test('nothing is installed without the word, the right kind of model, and a fresh check of the router', async () => {
  const e = new Engine(new Store(':memory:')); e.refreshNetwork = () => Promise.resolve();
  let sent = 0; e.firmware.send = () => { sent++; return Promise.resolve(); };
  await assert.rejects(e.installModel('netgear_r7000', 'INSTALL'), /cannot be installed automatically/);
  await assert.rejects(e.installModel('linksys_e2500-v1', 'INSTALL'), /cannot be installed automatically/);
  await assert.rejects(e.installModel('nonsense', 'INSTALL'), /Unknown/);
  if (e.firmware.possible) { await assert.rejects(e.installModel('netgear_r6220', 'yes'), /Type INSTALL/); await assert.rejects(e.installModel('netgear_r6220', 'INSTALL'), /check the router/); }
  // The router on the cable: only the exact model over the cable, by its own word, becomes the target.
  const on = (o: object) => { e.discover = () => Promise.resolve({ found: true, ip: '192.168.1.1', mac: '02:00:00:00:00:09', over: 'cable', openwrt: false, detected: { model: 'R6220', method: 'Netgear currentsetting.htm', at: 0 }, ...o } as never); e.ports = [{ name: 'eth0', connected: true } as never]; return e.checkTarget('netgear_r6220'); };
  const match = async (o: object) => { const r = await on(o); return r.found && r.match; };
  assert.equal(await match({}), true);
  for (const o of [{ over: 'wifi' }, { detected: { model: 'R6260', method: 'Netgear currentsetting.htm' } }, { detected: { model: 'R6220', method: 'login page title' } }, { detected: undefined }]) assert.equal(await match(o), false);
  if (e.firmware.possible) {
    e.firmware.checkNpcap = () => undefined; e.firmware.npcap = true;
    await assert.rejects(e.installModel('netgear_r6220', 'INSTALL'), /check the router/, 'a failed check removes the earlier target');
    await on({}); e.internetVia = 'eth0'; await assert.rejects(e.installModel('netgear_r6220', 'INSTALL'), /uses that cable/);
    await on({}); await assert.rejects(e.installModel('netgear_r6800', 'INSTALL'), /check the router/, 'the check counts for one model');
  }
  assert.equal(sent, 0); assert.equal(known('netgear_r6220').how, 'auto');
});
