import data from './data/catalog.json' with { type: 'json' };
import equipmentData from './data/equipment.json' with { type: 'json' };
import { BRANDS, type Brand } from './brands.ts';
import { MODELS, OPENWRT_REVIEWED } from './compat.ts';
import type { Verdict } from './types.ts';

/** One line of OpenWrt's hardware table. Short names keep the file small. */
interface Entry { b: string; m: string; v: string; t: string; r: string; ram: number; fl: number; no: number; p: string; i: string }
const entries = data.openwrt as Entry[], tomato = data.tomato as { n: string; v: string; note: string }[];
const flat = (s: string) => s.toLowerCase().replaceAll('+', 'plus').replaceAll('²', '2').replaceAll('³', '3').replace(/[^a-z0-9]+/g, '');

export type Kind = 'router' | 'mesh' | 'extender' | 'ap' | 'switch';
/** How its settings are reached: its own web page, the maker's app, both, a controller, not at all, or not certain. */
export type Managed = 'web' | 'app' | 'both' | 'controller' | 'none' | 'unsure';
interface Gear { b: string; m: string; k: Kind; a: Managed; o: { v: string; r: string; no: number; p: string }[] }
const gear = equipmentData as Gear[], gearKey = (g: Gear) => `eq:${g.b}|${g.m}`, gearByKey = new Map(gear.map((g) => [gearKey(g), g])), gearFlat = new Map(gear.map((g) => [flat(g.b + g.m), g]));
export const OTHER_VERSION = 'Another version, or not sure';
const kindOf = (t: string): Kind => (/switch/i.test(t) ? 'switch' : /extender|repeater/i.test(t) ? 'extender' : /access point|WiFi AP/i.test(t) ? 'ap' : 'router');
const keyOf = (e: Entry) => `cat:${e.b}|${e.m}|${e.v}`;
const byKey = new Map(entries.map((e) => [keyOf(e), e]));
const words = entries.map((e) => `${e.b} ${e.m} ${e.v}`.toLowerCase());
const extra = gear.filter((g) => !g.o.length).length;
export const catalogInfo = { routers: entries.length + extra, brands: new Set([...entries, ...gear].map((e) => e.b.toLowerCase())).size, date: data.date };

export interface CatalogHit { model: string; name: string; status: Verdict['status']; note: string; guided: boolean; kind: Kind }
const nameOf = (e: Entry) => `${e.b} ${e.m}${e.v && e.v !== '-' ? ` ${e.v}` : ''}`;
const tomatoFor = (e: Entry) => tomato.find((t) => flat(t.n) === flat(`${e.b}${e.m}`) || flat(t.n).endsWith(flat(e.m)) && flat(t.n).startsWith(flat(e.b).slice(0, 4)));

export function catalogVerdict(e: Entry): Verdict {
  const release = Number.parseFloat(e.r), current = release >= 24, page = e.p.startsWith('toh/') ? `https://openwrt.org/${e.p}` : 'https://openwrt.org/toh/start', t = tomatoFor(e), sources = [page, ...(t ? ['https://wiki.freshtomato.org/doku.php/hardware_compatibility'] : [])];
  const small = e.ram > 0 && e.ram < 64 || e.fl > 0 && e.fl < 8, also = t ? ' FreshTomato supports it too.' : '', wifi = e.no ? 'Wi-Fi does not fully work with OpenWrt on this router.' : 'No known Wi-Fi problems are listed.', recovery = e.i && e.i !== '-' ? `Installation methods listed by OpenWrt: ${e.i}.` : 'See the OpenWrt page.';
  if (current && !e.no && !small) return { status: 'supported', firmware: `OpenWrt ${e.r}`, summary: `OpenWrt supports this router.${also}`, wifi, recovery, sources };
  if (current) return { status: 'experimental', firmware: t ? `FreshTomato, or OpenWrt ${e.r}` : `OpenWrt ${e.r}`, summary: `${e.no ? 'OpenWrt runs, but its Wi-Fi does not fully work.' : 'OpenWrt runs, but memory is tight.'}${also}`, wifi, recovery, sources };
  if (/snapshot/i.test(e.r)) return { status: 'experimental', firmware: 'OpenWrt test version', summary: `Only a test version of OpenWrt exists.${also}`, wifi, recovery, sources };
  if (e.r && e.r !== '-') return { status: 'eol', firmware: t ? 'FreshTomato' : 'Keep the original', summary: `OpenWrt no longer supports it (${e.r}).${also}`, wifi, recovery, sources };
  return { status: t ? 'experimental' : 'vendor-only', firmware: t ? 'FreshTomato' : 'Keep the original', summary: `OpenWrt does not support it.${also}`, wifi: 'Works on its own firmware.', recovery, sources };
}

const isCurrent = (r: string) => Number.parseFloat(r) >= 24;
function gearVerdict(g: Gear, revision: string): Verdict {
  const support = BRANDS[g.b]?.support, own = g.a === 'none' ? 'It has no settings, so there is no firmware to choose.' : 'Keep the original';
  const base = { wifi: g.k === 'switch' ? 'Has no Wi-Fi.' : 'Works on its own firmware.', recovery: `See the ${g.b} support page.`, sources: support ? [support] : [] };
  if (!g.o.length) return { ...base, status: 'vendor-only', firmware: own, summary: g.a === 'none' ? 'Works as soon as you plug it in.' : `Runs ${g.b} firmware. OpenWrt's list does not mention this model.` };
  const pages = [...new Set(g.o.map((o) => (o.p.startsWith('toh/') ? `https://openwrt.org/${o.p}` : 'https://openwrt.org/toh/start')))], sources = [...pages, ...base.sources], good = g.o.filter((o) => isCurrent(o.r) && !o.no), one = g.o.find((o) => o.v === revision);
  if (revision === OTHER_VERSION) return { ...base, status: 'vendor-only', firmware: own, summary: good.length ? `Use its own firmware. OpenWrt only supports ${good.map((o) => o.v).join(', ')}.` : 'Use its own firmware.', sources };
  if (!one && g.o.some((o) => o.v)) return { ...base, status: 'unknown', firmware: 'Depends on the version', summary: good.length ? `OpenWrt supports some versions: ${good.map((o) => o.v).join(', ')}.` : 'OpenWrt supports it only partly or no longer.', sources };
  const o = one ?? g.o[0]!, which = o.v ? 'this version' : 'it';
  if (isCurrent(o.r) && !o.no) return { ...base, status: 'supported', firmware: `OpenWrt ${o.r}, or keep the original`, summary: `OpenWrt supports ${which}.`, wifi: g.k === 'switch' ? 'Has no Wi-Fi.' : 'No known Wi-Fi problems are listed.', sources };
  if (isCurrent(o.r)) return { ...base, status: 'experimental', firmware: 'Keep the original', summary: `OpenWrt runs on ${which}, but its Wi-Fi does not fully work.`, wifi: 'Does not fully work with OpenWrt.', sources };
  return { ...base, status: /snapshot|external/i.test(o.r) ? 'experimental' : 'eol', firmware: 'Keep the original', summary: /snapshot|external/i.test(o.r) ? `Only a test version of OpenWrt exists for ${which}.` : `OpenWrt no longer supports ${which}.`, sources };
}

/** Searches by brand and model in any order. Without a search, the routers with step-by-step help come first. */
export function searchCatalog(query: string, limit = 30, kind?: Kind): CatalogHit[] {
  const guidedKind = (id: string): Kind => (id === 'pixlink' ? 'extender' : 'router');
  const q = query.toLowerCase().split(/\s+/).filter(Boolean), guided = MODELS.filter((m) => m.id !== 'other' && (!kind || guidedKind(m.id) === kind) && q.every((w) => `${m.name} ${Object.keys(m.revisions).join(' ')}`.toLowerCase().includes(w)));
  const out: CatalogHit[] = guided.map((m) => ({ model: m.id, name: m.name, status: 'unknown', note: 'Step-by-step help', guided: true, kind: guidedKind(m.id) }));
  if (q.length || kind) {
    const compact = flat(query);
    const own = gear.filter((g) => (!kind || g.k === kind) && !guided.some((x) => x.match.test(`${g.b} ${g.m}`)) && !(kind === undefined && MODELS.some((x) => x.id !== 'other' && x.match.test(`${g.b} ${g.m}`))) && (q.every((w) => `${g.b} ${g.m}`.toLowerCase().includes(w)) || (compact.length > 2 && flat(g.b + g.m).includes(compact))));
    for (const g of own.sort((a, b) => Number(flat(b.m) === compact) - Number(flat(a.m) === compact)).slice(0, limit - out.length)) { const v = gearVerdict(g, ''); out.push({ model: gearKey(g), name: `${g.b} ${g.m}`, status: v.status, note: v.summary, guided: false, kind: g.k }); }
    const hits = entries.map((e, i) => ({ e, i })).filter(({ e, i }) => (q.every((w) => words[i]!.includes(w)) || (compact.length > 3 && flat(words[i]!).includes(compact))) && !MODELS.some((g) => g.id !== 'other' && g.match.test(`${e.b} ${e.m}`)) && !gearFlat.has(flat(e.b + e.m)) && (!kind || kindOf(e.t) === kind));
    for (const { e } of hits.sort((a, b) => a.e.m.length - b.e.m.length).slice(0, Math.max(0, limit - out.length))) { const v = catalogVerdict(e); out.push({ model: keyOf(e), name: nameOf(e), status: v.status, note: v.summary, guided: false, kind: kindOf(e.t) }); }
  }
  return out;
}

/** Finds a catalogue model in the text a device shows about itself. Only distinctive names count. */
export function guessModel(text: string): string | undefined {
  const guided = MODELS.find((m) => m.id !== 'other' && m.match.test(text));
  if (guided) return guided.id;
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const known = gear.filter((g) => { const m = flat(g.m); return m.length >= 4 && /\d/.test(m) && t.replaceAll(' ', '|').includes(`|${g.m.toLowerCase().replace(/[^a-z0-9]+/g, '|')}|`); }).sort((a, b) => b.m.length - a.m.length)[0];
  if (known) return gearKey(known);
  let best: Entry | undefined;
  for (const e of entries) {
    const m = e.m.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (m.length >= 4 && /\d/.test(m) && /[a-z]/.test(m) && t.includes(` ${m} `) && (!best || m.length > best.m.length)) best = e;
  }
  return best && keyOf(best);
}

export interface ModelInfo { name: string; verdict: (revision: string) => Verdict; revisions: string[]; labelHint: string; guided: boolean; matches: (boardModel: string) => boolean; kind: Kind; managed: Managed; brand?: Brand }
export function modelInfo(model: string): ModelInfo | undefined {
  const m = MODELS.find((x) => x.id === model);
  if (m) return { name: m.name, revisions: Object.keys(m.revisions), labelHint: m.labelHint, guided: m.id !== 'other', kind: m.id === 'pixlink' ? 'extender' : 'router', managed: 'web', matches: (b) => m.match.test(b), verdict: (r) => (Object.hasOwn(m.revisions, r) ? m.revisions[r]! : { status: 'unknown', summary: m.unknown, firmware: 'Depends on the version', wifi: 'Depends on the version', recovery: 'Depends on the version', sources: [] }) };
  const g = gearByKey.get(model);
  if (g) { const versions = g.o.map((o) => o.v).filter(Boolean); return { name: `${g.b} ${g.m}`, revisions: versions.length ? [...new Set(versions), OTHER_VERSION] : [], labelHint: 'The version is on the label, often after "Ver:" or "H/W".', guided: false, kind: g.k, managed: g.a, brand: BRANDS[g.b], matches: () => true, verdict: (r) => gearVerdict(g, r) }; }
  const e = byKey.get(model);
  // OpenWrt sometimes names a board differently from its shop name, so catalogue routers are tied to their hardware address instead.
  return e && { name: nameOf(e), revisions: [], labelHint: 'Compare the model and version on its label.', guided: false, kind: kindOf(e.t), managed: kindOf(e.t) === 'switch' ? 'unsure' : 'web', brand: BRANDS[e.b], matches: () => true, verdict: () => catalogVerdict(e) };
}
export { OPENWRT_REVIEWED };
