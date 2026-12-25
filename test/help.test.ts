import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { GUIDES, PROBLEMS } from '../web/src/help-content.ts';
import { Store } from '../server/store.ts';

test('every link inside the app leads to a page that exists', () => {
  const src = readdirSync('web/src').filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(`web/src/${f}`, 'utf8')).join('\n');
  const links = [...src.matchAll(/go\('([^']+)'\)|\bto: '([^']+)'/g)].map((m) => (m[1] ?? m[2])!), ids = new Set([...GUIDES, ...PROBLEMS].map((x) => x.id));
  assert.ok(links.length > 15);
  for (const l of links) { const [place, sub] = l.split('/'); assert.ok(['home', 'routers', 'network', 'help', 'settings'].includes(place!), l); if (place === 'help' && sub) assert.ok(ids.has(sub), l); if (place === 'network' && sub) assert.ok(['devices', 'speed', 'wifi', 'checkup', 'tests'].includes(sub), l); }
});
test('progress reflects what was really done', () => {
  const s = new Store(':memory:');
  assert.ok(Object.values(s.milestones()).every((v) => !v));
  s.seeDevice('aa:00:00:00:00:01', '192.168.1.2', true); s.labelDevice('aa:00:00:00:00:01', 'Laptop');
  assert.equal(s.milestones().named, true);
});
