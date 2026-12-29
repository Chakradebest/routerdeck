import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import data from './data/models.json' with { type: 'json' };
import { RouterError } from './openwrt.ts';

/** The right OpenWrt file for any model: found by its exact name and version, checked, and saved. Nothing is sent to a router. */
export type How = 'auto' | 'page' | 'special';
const HOW: Record<string, How> = { a: 'auto', p: 'page', s: 'special' };
const files = data.files as [name: string, id: string, target: string, wifi: number, how: string][], others = data.others as [brand: string, model: string][];
const BASE = `https://downloads.openwrt.org/releases/${data.version}/targets/`;
export const flat = (s: string) => s.toLowerCase().replaceAll('²', '2').replaceAll('³', '3').replace(/[^a-z0-9+]+/g, '');
export const modelCount = files.length;

/** Words count only from where a word of the name begins: "ac2" is not in "5ac2nD". */
const parts = (name: string) => name.split(/[\s/]+/).map(flat).filter(Boolean);
const fits = (name: string, words: string[]) => { const p = parts(name); return words.every((w) => p.some((x) => x.startsWith(w))); };

export interface ModelHit { id?: string; name: string; note: string; how?: How; noWifi?: boolean }
const NOTE: Record<How, string> = { auto: 'Installs from this app', page: 'Installs on the router\'s own page', special: 'Needs a special method, or it is not recorded' };
const kindOf = (brand: string, model: string) => (/^(TL-S|GS\d|GS-|GS1|DGS|LGS|CBS|Catalyst|USW|CSS|CRS|TEG|TPE|MS1|SG?1|RG-|S1730|S5735|DH-PFS|DS-3E|AT-GS|ST31|GX-U|XG-U|GWN7[78]|Instant On|25|29)/.test(model) ? 'switch' : /^(TL-WA|RE\d|EX\d{4}$|EAX|WN3|DAP|RP-|WRE|WS3|ME\d|MW300RE|A\d+$)|extender/i.test(model) && !(brand === 'Zyxel' && /^EX/.test(model)) ? 'extender' : 'router');
/** Exact names first. A device without a file is listed too, with the plain truth about it. */
export function searchModels(query: string, limit = 25): ModelHit[] {
  const q = flat(query);
  if (q.length < 2) return [];
  const words = query.toLowerCase().replaceAll('²', '2').replaceAll('³', '3').split(/\s+/).filter(Boolean).map(flat).filter(Boolean);
  const hits = files.map(([name, id, , wifi, how]) => ({ name, id, how: id === 'netgear_r8000' ? 'auto' as const : HOW[how]!, noWifi: wifi === 1, key: flat(name) })).filter((f) => f.key.includes(q) || fits(f.name, words))
    .sort((a, b) => Number(b.key.endsWith(q)) - Number(a.key.endsWith(q)) || a.name.length - b.name.length).slice(0, limit).map(({ name, id, how, noWifi }): ModelHit => ({ id, name, how, noWifi, note: noWifi ? 'OpenWrt runs on it, but its Wi-Fi would not fully work' : NOTE[how] }));
  // A name is only called unsupported when no version of it has a file.
  const none = others.filter(([b, m]) => { const key = flat(b + m); return (key.includes(q) || fits(`${b} ${m}`, words)) && !files.some(([name]) => { const f = flat(name), at = f.indexOf(flat(m)); return f.startsWith(flat(b).slice(0, 4)) && at >= 0 && !/^\d/.test(f.slice(at + flat(m).length)); }); });
  return [...hits, ...none.slice(0, Math.max(0, limit - hits.length)).map(([b, m]): ModelHit => ({ name: `${b} ${m}`, note: kindOf(b, m) === 'switch' ? 'A switch. OpenWrt has no files for it. Keep its own firmware' : `OpenWrt ${data.version} has no files for this ${kindOf(b, m)}. Keep its own firmware` }))];
}

export interface ImageFile { name: string; size: number; sha: string; use: 'first' | 'upgrade' }
interface Profiles { version_number?: string; profiles?: Record<string, { images?: { name: string; type: string; sha256: string; size?: number }[] }> }
const FIRST = /^(factory|factory-[A-Z]{2}|web-ui-factory|ui-factory|chk|trx)$/;
async function profilesOf(target: string): Promise<Profiles> {
  const r = await fetch(`${BASE}${target}/profiles.json`, { signal: AbortSignal.timeout(30_000) }).catch(() => { throw new RouterError('OpenWrt\'s server cannot be reached. Check the internet connection.'); });
  if (!r.ok) throw new RouterError(`OpenWrt's server answered ${r.status}.`);
  return await r.json() as Profiles;
}
export function known(id: string) {
  const f = files.find((x) => x[1] === id && x[4] === 'a') ?? files.find((x) => x[1] === id);
  if (!f) throw new RouterError('Unknown router model.');
  return { name: f[0], how: HOW[f[4]]!, wifi: (['good', 'broken', 'unknown'] as const)[f[3]]!, target: f[2], page: `https://firmware-selector.openwrt.org/?version=${data.version}&target=${encodeURIComponent(f[2])}&id=${encodeURIComponent(id)}`, wiki: `https://openwrt.org/toh/start?dataflt%5BModel*~%5D=${encodeURIComponent(f[0].split(' ').slice(1, 3).join(' '))}` };
}
export function pickFiles(p: Profiles, id: string): { images: ImageFile[]; special: number } {
  const all = Object.hasOwn(p.profiles ?? {}, id) ? p.profiles![id]!.images ?? [] : [];
  const images = all.filter((i) => (FIRST.test(i.type) || i.type === 'sysupgrade') && /^[\w.+-]+$/.test(i.name) && /^[0-9a-f]{64}$/.test(i.sha256)).map((i): ImageFile => ({ name: i.name, size: i.size ?? 0, sha: i.sha256, use: i.type === 'sysupgrade' ? 'upgrade' : 'first' }));
  return { images: images.sort((a, b) => a.use.localeCompare(b.use)), special: all.length - images.length };
}
export async function imagesFor(id: string) {
  const k = known(id);
  return { id, name: k.name, how: k.how, wifi: k.wifi, version: data.version, page: k.page, wiki: k.wiki, ...pickFiles(await profilesOf(k.target), id) };
}
/** Downloads one file, and keeps it only when it is exactly what OpenWrt published for this model. */
export async function saveImage(id: string, name: string, folder: string): Promise<string> {
  const k = known(id), image = pickFiles(await profilesOf(k.target), id).images.find((i) => i.name === name);
  if (!image) throw new RouterError('This file is not published for this model.');
  const r = await fetch(`${BASE}${k.target}/${image.name}`, { signal: AbortSignal.timeout(600_000) }).catch(() => { throw new RouterError('The download stopped. Check the internet connection.'); });
  if (!r.ok) throw new RouterError(`OpenWrt's server answered ${r.status}.`);
  const d = Buffer.from(await r.arrayBuffer());
  if (createHash('sha256').update(d).digest('hex') !== image.sha) throw new RouterError('The file arrived damaged, so it was not kept. Try again.');
  mkdirSync(folder, { recursive: true });
  const path = join(folder, image.name);
  writeFileSync(path, d);
  return path;
}
/** Netgear routers state their own model without a login. "R6700v2" is the R6700 v2, and a bare name is the first version. */
export function isThisNetgear(id: string, said: string | undefined): boolean {
  const k = known(id), want = flat(k.name).replace(/^netgear/, '').replace(/v1$/, '');
  return said !== undefined && want.length >= 5 && flat(said).replace(/v1$/, '') === want;
}
