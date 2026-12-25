// Builds server/data/catalog.json from OpenWrt's hardware table and FreshTomato's compatibility list.
import { writeFileSync } from 'node:fs';
const get = async (u) => { const r = await fetch(u, { headers: { 'user-agent': 'routerdeck-catalog' } }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; };
const toh = await (await get('https://openwrt.org/toh.json')).json(), at = Object.fromEntries(toh.columns.map((c, i) => [c, i]));
const text = (v) => (Array.isArray(v) ? v.join(' ') : v ?? '').toString().replace(/^-$/, '').trim(), n = (v) => Number.parseInt(text(v), 10) || 0;
const list = toh.entries.map((e) => { const g = (k) => e[at[k]]; return {
  b: text(g('brand')), m: text(g('model')), v: text(g('version')), t: text(g('devicetype')), r: text(g('supportedcurrentrel')), ram: n(g('rammb')), fl: n(g('flashmb')),
  no: /wifi/i.test(text(g('unsupported_functions'))) ? 1 : 0, p: text(g('devicepage')).replaceAll(':', '/'), i: text(g('installationmethods')).slice(0, 80) }; }).filter((x) => x.b && x.m);
const html = await (await get('https://wiki.freshtomato.org/doku.php/hardware_compatibility')).text();
const clean = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const tomato = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => clean(c[1]))).filter((c) => /^(MIPS|ARM)/.test(c[2] ?? '')).map((c) => ({ n: c[0], v: c[1], note: c.at(-1)?.slice(0, 160) ?? '' }));
if (list.length < 1500 || tomato.length < 40) throw new Error(`Too few entries: ${list.length}, ${tomato.length}`);
writeFileSync('server/data/catalog.json', JSON.stringify({ date: new Date().toISOString().slice(0, 10), openwrt: list, tomato }));
console.log(list.length, 'OpenWrt entries,', new Set(list.map((x) => x.b.toLowerCase())).size, 'brands,', tomato.length, 'FreshTomato entries');
