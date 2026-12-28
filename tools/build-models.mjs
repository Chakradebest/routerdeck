// Builds server/data/models.json: which exact models OpenWrt publishes files for, and other well-known
// network devices that have none, so that the app can say so instead of finding nothing.
import { readFileSync, writeFileSync } from 'node:fs';
import { VERSION } from '../server/firmware.ts';
const r = await fetch(`https://downloads.openwrt.org/releases/${VERSION}/.overview.json`);
if (!r.ok) throw new Error(`OpenWrt answered ${r.status}`);
const files = (await r.json()).profiles.flatMap((p) => p.titles.map((t) => [[t.vendor, t.model, t.variant].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(), p.id, p.target])).filter(([n]) => n).sort((a, b) => a[0].localeCompare(b[0]));
if (files.length < 1500) throw new Error(`Too few models: ${files.length}`);
const others = readFileSync('tools/models.txt', 'utf8').split(/\r?\n/).filter((l) => l.includes('|')).flatMap((l) => { const [brand, list] = l.split('|'); return list.split(',').map((m) => [brand.trim(), m.trim()]); });
writeFileSync('server/data/models.json', JSON.stringify({ version: VERSION, date: new Date().toISOString().slice(0, 10), files, others }));
console.log(files.length, 'models with files,', others.length, 'well-known devices');
