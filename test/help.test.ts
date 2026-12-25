import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUIDES, TOPICS } from '../web/src/help-content.ts';
import { Store } from '../server/store.ts';

const nav = [...readFileSync('web/src/main.tsx', 'utf8').matchAll(/\['(\w+)', '[^']+', \w+\]/g)].map((m) => m[1]!);
test('every page in the menu has a help topic, and help never points to a missing page', () => {
  assert.ok(nav.length > 10);
  assert.deepEqual(nav.filter((id) => id !== 'help' && !TOPICS.some((t) => t.id === id)), []);
  assert.deepEqual([...TOPICS.map((t) => t.id), ...GUIDES.map((g) => g.page)].filter((id) => !nav.includes(id)), []);
});
test('progress reflects what was really done', () => {
  const s = new Store(':memory:');
  assert.ok(Object.values(s.milestones()).every((v) => !v));
  s.seeDevice('aa:00:00:00:00:01', '192.168.1.2', true); s.labelDevice('aa:00:00:00:00:01', 'Laptop');
  s.recordChange('other', 'x', [], 'undone');
  assert.deepEqual(Object.entries(s.milestones()).filter(([, v]) => v).map(([k]) => k), ['named', 'undone']);
});
