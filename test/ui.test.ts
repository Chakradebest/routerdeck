import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorsOf, contrast, THEMES } from '../web/src/themes.ts';
import { currentStep, journey, nextStep, type Fleet } from '../web/src/journey.ts';
import { guidesFor } from '../web/src/guides.ts';
import type { AppState } from '../web/src/api.ts';

test('every theme is readable in light and dark', () => {
  for (const t of THEMES) for (const mode of ['light', 'dark'] as const) {
    const c = colorsOf(t, mode), at = (a: string, b: string) => contrast(c[a]!, c[b]!);
    for (const bg of ['canvas', 'surface', 'raised']) { assert.ok(at('text', bg) >= 7, `${t.id} ${mode} text on ${bg}: ${at('text', bg).toFixed(1)}`); assert.ok(at('text-2', bg) >= 4.5, `${t.id} ${mode} text-2 on ${bg}: ${at('text-2', bg).toFixed(1)}`); }
    assert.ok(at('on-primary', 'primary') >= 4.5, `${t.id} ${mode} button: ${at('on-primary', 'primary').toFixed(1)}`);
    assert.ok(at('accent', 'surface') >= 3 && at('accent', 'raised') >= 3, `${t.id} ${mode} accent`);
  }
});
const f = (o: object) => ({ id: 'a', model: 'r8000', name: 'R8000', revision: '', revisions: ['R8000', 'R8000P'], ip: '', ...o }) as unknown as Fleet;
test('each router shows exactly one next step, from plugging in to protected', () => {
  const m = { noPassword: true, radios: [{}], networks: [{ live: false }], filter: { on: false } };
  const at = (o: object) => currentStep(f(o))?.id;
  assert.equal(at({}), 'found');
  assert.equal(at({ ip: '192.168.1.1', detected: { ports: { http: false } } }), 'found');
  const seen = { ip: '192.168.1.1', detected: { model: 'R8000' } };
  assert.equal(at(seen), 'version');
  assert.equal(at({ ...seen, revision: 'R8000' }), 'firmware');
  assert.equal(at({ ...seen, mac: 'x' }), 'signin');
  assert.equal(at({ ...seen, managed: m }), 'password');
  assert.equal(at({ ...seen, managed: { ...m, noPassword: false } }), 'wifi');
  assert.equal(at({ ...seen, managed: { ...m, noPassword: false, networks: [{ live: true, uplink: true }] } }), 'wifi');
  assert.equal(at({ ...seen, managed: { ...m, noPassword: false, networks: [{ live: true }] } }), 'protect');
  assert.equal(at({ ...seen, managed: { ...m, noPassword: false, networks: [{ live: true }], filter: { on: true } } }), undefined);
  assert.deepEqual(journey(f({ model: 'e900', ...seen, revision: 'v1' })).map((s) => s.id), ['found', 'version', 'use']);
});
test('the home page always has one clear thing to do', () => {
  const s = (o: object) => nextStep({ fleet: [], findings: [], milestones: { scan: true }, onMain: true, network: { interfaceAlias: 'Wi-Fi' }, internetVia: 'Wi-Fi', ...o } as unknown as AppState);
  assert.equal(s({}).to, 'routers/add');
  assert.equal(s({ internetVia: 'Ethernet' }).level, 'critical');
  assert.equal(s({ pending: { phase: 'waiting', fleetId: 'x', title: 't' } }).to, 'routers/x');
  assert.equal(s({ fleet: [f({ ip: '1', detected: { model: 'R8000' }, revision: 'R8000' })] }).to, 'routers/a');
});
test('every kind of router has something useful to do', () => { for (const m of ['ea6900', 'e2500', 'e900', 'pixlink', 'cat:x']) for (const st of ['supported', 'eol', 'unknown']) assert.ok(guidesFor(m, st, 'x').every((g) => g.steps.length >= 3)); });
