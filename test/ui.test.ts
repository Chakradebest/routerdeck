import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorsOf, contrast, THEMES } from '../web/src/themes.ts';
import { currentStep, journey, nextStep, type Fleet } from '../web/src/journey.ts';
import { guidesFor } from '../web/src/guides.ts';
import { readFileSync } from 'node:fs';
import { guessModel, modelInfo, OTHER_VERSION, searchCatalog } from '../server/catalog.ts';
import type { AppState } from '../web/src/api.ts';

test('every theme is readable in light and dark', () => {
  for (const t of THEMES) for (const mode of ['light', 'dark'] as const) {
    const c = colorsOf(t, mode), at = (a: string, b: string) => contrast(c[a]!, c[b]!);
    for (const bg of ['canvas', 'surface', 'raised']) { assert.ok(at('text', bg) >= 7, `${t.id} ${mode} text on ${bg}: ${at('text', bg).toFixed(1)}`); assert.ok(at('text-2', bg) >= 4.5, `${t.id} ${mode} text-2 on ${bg}: ${at('text-2', bg).toFixed(1)}`); }
    assert.ok(at('on-primary', 'primary') >= 4.5, `${t.id} ${mode} button: ${at('on-primary', 'primary').toFixed(1)}`);
    assert.ok(at('accent', 'surface') >= 3 && at('accent', 'raised') >= 3, `${t.id} ${mode} accent`);
  }
});
const f = (o: object) => ({ id: 'a', model: 'r8000', name: 'R8000', kind: 'router', control: 'web', ready: false, revision: '', revisions: ['R8000', 'R8000P'], ip: '', ...o }) as unknown as Fleet;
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
  const s = (o: object) => nextStep({ fleet: [], findings: [], suggestions: [], milestones: { scan: true }, onMain: true, network: { interfaceAlias: 'Wi-Fi' }, internetVia: 'Wi-Fi', ...o } as unknown as AppState);
  assert.equal(s({}).to, 'routers');
  assert.equal(s({ suggestions: [{ ip: '1', mac: 'm', model: 'x', name: 'TP-Link RE305' }], fleet: [f({ kind: 'switch', control: 'none', ready: true })] }).title, 'Is this yours? TP-Link RE305');
  assert.equal(s({ internetVia: 'Ethernet' }).level, 'critical');
  assert.equal(s({ pending: { phase: 'waiting', fleetId: 'x', title: 't' } }).to, 'routers/x');
  assert.equal(s({ fleet: [f({ ip: '1', detected: { model: 'R8000' }, revision: 'R8000' })] }).to, 'routers/a');
});
const info = (model: string) => { const m = modelInfo(model)!; return { model, kind: m.kind, control: m.managed, brand: m.brand, verdict: m.verdict('') } as Parameters<typeof guidesFor>[0]; };
test('all requested equipment can be found by name and has help that fits its type', () => {
  const lines = readFileSync('tools/lists/equipment.txt', 'utf8').split('\n').filter((l) => l.includes('|') && !l.startsWith('#'));
  let count = 0;
  for (const line of lines) {
    const [brand, kind, , models] = line.split('|').map((x) => x.trim()) as [string, string, string, string];
    for (const m of models.split(',').map((x) => x.trim())) {
      count++;
      const hit = searchCatalog(`${brand} ${m}`, 40).find((h) => h.name.toLowerCase().includes(m.toLowerCase()) || (h.guided && /E900|E2500|R8000/.test(m)));
      assert.ok(hit, `${brand} ${m} is not found`); assert.equal(hit.kind, kind, `${brand} ${m}`);
      const guides = guidesFor(info(hit.model)), text = JSON.stringify(guides);
      assert.ok(guides.length > 0 && guides.every((g) => g.steps.length >= 3), m);
      if (kind === 'switch') assert.doesNotMatch(text, /WPS|Wi-Fi password|DHCP/, m);
      if (kind === 'extender') assert.match(text, /halfway/, m);
      if (!hit.guided) assert.ok(modelInfo(hit.model)!.brand?.support.startsWith('https://'), `${brand} has no support page`);
    }
  }
  assert.equal(count, 331);
});
test('only routers with their own page ask for a cable', () => {
  const at = (o: object) => journey(f({ model: 'x', revisions: [], ...o })).map((x) => x.id);
  assert.deepEqual(at({ kind: 'switch', control: 'none' }), ['use']);
  assert.deepEqual(at({ kind: 'mesh', control: 'app' }), ['use']);
  assert.deepEqual(at({ kind: 'extender', revisions: ['v1', 'v3'] }), ['version', 'use']);
  assert.deepEqual(at({ kind: 'router' }), ['found', 'version', 'use']);
  assert.ok(at({ kind: 'extender', ip: '1', detected: { model: 'OpenWrt' } }).includes('signin'));
  assert.equal(currentStep(f({ model: 'x', kind: 'switch', control: 'none', revisions: [], ready: true })), undefined);
});
test('a version decides the advice, and similar names stay apart', () => {
  const m = modelInfo('eq:TP-Link|RE305')!;
  assert.deepEqual(m.revisions, ['v1', 'v3', OTHER_VERSION]);
  assert.equal(modelInfo('eq:Ubiquiti|UniFi U6+')!.verdict('').status, 'supported');
  assert.deepEqual([m.verdict('').status, m.verdict('v1').status, m.verdict(OTHER_VERSION).status], ['unknown', 'supported', 'vendor-only']);
  assert.notEqual(searchCatalog('eero 6+')[0]!.model, searchCatalog('amazon eero 6')[0]!.model);
  assert.deepEqual(['RE305', 'RE220', 'Archer C6'].map(guessModel), ['eq:TP-Link|RE305', 'eq:TP-Link|RE220', 'eq:TP-Link|Archer C6']);
  assert.deepEqual(['Linksys RE9000', 'Linksys E900', 'netgear,r8000', 'R8000P', 'Linksys E2500 V3'].map(guessModel).map((x) => x?.replace('eq:Linksys|', '')), ['RE9000', 'e900', 'r8000', guessModel('R8000P'), 'e2500']);
  assert.notEqual(guessModel('R8000P'), 'r8000');
  for (const x of ['Galaxy-A52', 'Some-Pad-5', 'iPhone', 'DESKTOP-A15B2', 'my-tablet']) assert.equal(guessModel(x), undefined, x);
  assert.ok(searchCatalog('', 40, 'switch').every((h) => h.kind === 'switch'));
});
