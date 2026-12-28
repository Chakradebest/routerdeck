import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BOARD, checkImage, Firmware, shellQuote } from '../server/firmware.ts';
import { DOORS, scanDoors } from '../server/scan.ts';
import { Store } from '../server/store.ts';
import { Engine } from '../server/engine.ts';
import type { FleetDevice, WiredPort } from '../server/types.ts';

const sum = (d: Buffer) => { let a = 0, b = 0; for (const x of d) { a = (a + x) >>> 0; b = (b + a) >>> 0; } const f = (c: number) => { const v = (c & 0xffff) + (c >>> 16); return ((v >>> 16) + v) & 0xffff; }; return ((f(b) << 16) | f(a)) >>> 0; };
function image(board = BOARD) {
  const body = Buffer.from('firmware '.repeat(500)), h = Buffer.alloc(40 + board.length);
  h.write('*#$^', 0, 'latin1'); h.writeUInt32BE(h.length, 4); h.writeUInt32BE(body.length, 24); h.write(board, 40, 'latin1');
  h.writeUInt32BE(sum(body), 32); h.writeUInt32BE(sum(h), 36);
  return Buffer.concat([h, body]);
}
test('only a complete, undamaged image for this exact board is accepted', () => {
  assert.equal(checkImage(image()).ok, true);
  assert.match(checkImage(image('U12H270T00_NETGEAR')).reason!, /not for the R8000/);
  for (const at of [9, 45, 60, 3000]) { const d = image(); d[at]! ^= 1; assert.equal(checkImage(d).ok, false, `changed byte ${at}`); }
  assert.equal(checkImage(image().subarray(0, 3000)).ok, false);
  assert.equal(checkImage(Buffer.from('<html>')).ok, false);
});
test('the real files are accepted', { skip: process.env.ROUTERDECK_TEST_IMAGES ? false : 'ROUTERDECK_TEST_IMAGES is not set' }, () => {
  for (const f of process.env.ROUTERDECK_TEST_IMAGES!.split('|')) assert.deepEqual(checkImage(readFileSync(f)), { ok: true, board: BOARD });
});
test('installation is refused unless everything is confirmed and in place', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rd-'));
  try {
    const e = new Engine(new Store(':memory:'), dir); e.refreshNetwork = () => Promise.resolve();
    await assert.rejects(e.flash('openwrt', 'yes'), /INSTALL R8000/);
    await assert.rejects(e.flash('openwrt', 'INSTALL R8000'), /Not ready/);
    await assert.rejects(e.flash('stock', 'INSTALL R8000'), /Not ready/);
    await assert.rejects(new Firmware(dir).flash('openwrt', 'aa:bb:cc:dd:ee:ff', 'Ethernet'), new Firmware(dir).possible ? /Prepare the files/ : /Windows and Linux only/);
    assert.throws(() => e.finishFlash());
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('paths reach the Linux script as one word each', () => {
  assert.equal(shellQuote('/home/a b/it\'s $(x)'), `'/home/a b/it'\\''s $(x)'`);
});
test('the identity check needs a recent answer from the right model, and recovery works without it', () => {
  const f = new Firmware(tmpdir()), port = { name: 'Ethernet', connected: true } as WiredPort;
  const d = (o: object) => ({ id: 'r8000', revision: 'R8000', spare: true, detected: { model: 'R8000', at: Date.now(), method: '' }, ...o }) as FleetDevice;
  const id = (x: FleetDevice, via = 'Wi-Fi') => Object.fromEntries(f.checks(x, [port], via, 'aa:bb:cc:dd:ee:ff').map((c) => [c.id, c.ok]));
  assert.equal(id(d({})).identity, true);
  for (const bad of [{ revision: 'R8000P' }, { spare: false }, { detected: undefined }, { detected: { model: 'R7000', at: Date.now() } }, { detected: { model: 'R8000', at: Date.now() - 2 * 864e5 } }]) assert.equal(id(d(bad)).identity, false);
  assert.equal(id(d({}), 'Ethernet').route, false);
  assert.deepEqual(f.checks(undefined, [], undefined, undefined).filter((c) => c.recovery).map((c) => c.id), process.platform === 'win32' ? ['files', 'npcap', 'known'] : ['files', 'known']);
});
test('the device check tries only the listed services and reports what is open', async () => {
  const seen = new Set<number>();
  const r = await scanDoors([{ mac: 'a', ip: '192.168.1.10' }, { mac: 'b', ip: '192.168.1.9' }], () => undefined, async (ip, port) => { seen.add(port); return ip.endsWith('.10') && port === 23; });
  assert.deepEqual(r, [{ mac: 'b', ip: '192.168.1.9', doors: [] }, { mac: 'a', ip: '192.168.1.10', doors: [23] }]);
  assert.deepEqual([...seen].sort((a, b) => a - b), DOORS.map((d) => d.port).sort((a, b) => a - b));
});
