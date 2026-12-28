import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flat, pickFiles, searchModels } from '../server/images.ts';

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
