// Builds server/data/models.json: which exact models OpenWrt publishes files for, and other well-known
// network devices that have none, so that the app can say so instead of finding nothing.
import { readFileSync, writeFileSync } from 'node:fs';
import { VERSION } from '../server/firmware.ts';
import { pickFiles } from '../server/images.ts';
const r = await fetch(`https://downloads.openwrt.org/releases/${VERSION}/.overview.json`);
if (!r.ok) throw new Error(`OpenWrt answered ${r.status}`);
const files = (await r.json()).profiles.flatMap((p) => p.titles.map((t) => [[t.vendor, t.model, t.variant].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(), p.id, p.target])).filter(([n]) => n).sort((a, b) => a[0].localeCompare(b[0]));
if (files.length < 1500) throw new Error(`Too few models: ${files.length}`);
// Netgear models that the author of nmrpflash lists as tested, that OpenWrt has a first file for, and whose Wi-Fi works with it.
const AUTO = new Set(['netgear_ex6100v2', 'netgear_ex6150v2', 'netgear_r6020', 'netgear_r6080', 'netgear_r6100', 'netgear_r6220', 'netgear_r6700-v2', 'netgear_r6800', 'netgear_r6900-v2', 'netgear_rbr40', 'netgear_rbr50', 'netgear_rbs40', 'netgear_rbs50', 'netgear_srr60', 'netgear_srs60', 'netgear_wax202', 'netgear_wndr3800', 'netgear_wndr4300', 'netgear_wndr4500-v3']);
const flat = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ''), toh = JSON.parse(readFileSync('server/data/catalog.json', 'utf8')).openwrt, exact = new Map(), loose = new Map();
for (const e of toh) { for (const v of e.v ? e.v.split(' ') : ['']) { const k = flat(e.b + e.m + v); exact.set(k, [...(exact.get(k) ?? []), e]); } const k = flat(e.b + e.m); loose.set(k, [...(loose.get(k) ?? []), e]); }
// w: 0 no known problem, 1 Wi-Fi does not fully work, 2 not recorded. h: a automatic, p the router's own update page, s another method.
// Only models with a published file for a first installation can be automatic or guided.
const hasFirst = new Set(), types = {};
for (const target of new Set(files.map((f) => f[2]))) {
  const p = await fetch(`https://downloads.openwrt.org/releases/${VERSION}/targets/${target}/profiles.json`);
  if (!p.ok) throw new Error(`${target}: ${p.status}`);
  const j = await p.json();
  for (const [id, v] of Object.entries(j.profiles)) { if (pickFiles(j, id).images.some((i) => i.use === 'first')) hasFirst.add(id); else for (const i of v.images) types[i.type] = (types[i.type] ?? 0) + 1; }
}
console.log('Without a first file, these kinds exist:', JSON.stringify(Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 25)));
for (const f of files) {
  const k = flat(f[0]), found = exact.get(k) ?? loose.get(k) ?? loose.get(k.replace(/v\d+$/, ''));
  const w = !found ? 2 : found.some((e) => e.no) ? 1 : 0, h = !hasFirst.has(f[1]) ? 's' : AUTO.has(f[1]) && w === 0 ? 'a' : found?.every((e) => /GUI OEM/.test(e.i)) ? 'p' : 's';
  f.push(w, h);
}
for (const id of AUTO) if (!files.some((f) => f[1] === id && f[4] === 'a')) throw new Error(`${id} has no files, or its Wi-Fi does not work`);
const others = readFileSync('tools/models.txt', 'utf8').split(/\r?\n/).filter((l) => l.includes('|')).flatMap((l) => { const [brand, list] = l.split('|'); return list.split(',').map((m) => [brand.trim(), m.trim()]); });
writeFileSync('server/data/models.json', JSON.stringify({ version: VERSION, date: new Date().toISOString().slice(0, 10), files, others }));
console.log(Object.entries(Object.groupBy(files, (f) => `wifi ${f[3]}, ${f[4]}`)).map(([k, v]) => `${k}: ${v.length}`).join(' | '));
console.log(files.length, 'models with files,', others.length, 'well-known devices');
