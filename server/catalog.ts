import data from './data/catalog.json' with { type: 'json' };
import { MODELS, OPENWRT_REVIEWED } from './compat.ts';
import type { Verdict } from './types.ts';

/** One line of OpenWrt's hardware table. Short names keep the file small. */
interface Entry { b: string; m: string; v: string; t: string; r: string; ram: number; fl: number; no: number; p: string; i: string }
const entries = data.openwrt as Entry[], tomato = data.tomato as { n: string; v: string; note: string }[];
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const keyOf = (e: Entry) => `cat:${e.b}|${e.m}|${e.v}`;
const byKey = new Map(entries.map((e) => [keyOf(e), e]));
const words = entries.map((e) => `${e.b} ${e.m} ${e.v}`.toLowerCase());
export const catalogInfo = { routers: entries.length, brands: new Set(entries.map((e) => e.b.toLowerCase())).size, date: data.date };

export interface CatalogHit { model: string; name: string; status: Verdict['status']; note: string; guided: boolean }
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

/** Searches by brand and model in any order. Without a search, the routers with step-by-step help come first. */
export function searchCatalog(query: string, limit = 30): CatalogHit[] {
  const q = query.toLowerCase().split(/\s+/).filter(Boolean), guided = MODELS.filter((m) => m.id !== 'other' && q.every((w) => `${m.name} ${Object.keys(m.revisions).join(' ')}`.toLowerCase().includes(w)));
  const out: CatalogHit[] = guided.map((m) => ({ model: m.id, name: m.name, status: 'unknown', note: 'Step-by-step help', guided: true }));
  if (q.length) {
    const compact = flat(query);
    const hits = entries.map((e, i) => ({ e, i })).filter(({ e, i }) => (q.every((w) => words[i]!.includes(w)) || (compact.length > 3 && flat(words[i]!).includes(compact))) && !guided.some((g) => g.match.test(`${e.b} ${e.m}`)));
    for (const { e } of hits.sort((a, b) => a.e.m.length - b.e.m.length).slice(0, limit - out.length)) { const v = catalogVerdict(e); out.push({ model: keyOf(e), name: nameOf(e), status: v.status, note: v.summary, guided: false }); }
  }
  return out;
}

/** Finds a catalogue model in the text a device shows about itself. Only distinctive names count. */
export function guessModel(text: string): string | undefined {
  const guided = MODELS.find((m) => m.id !== 'other' && m.match.test(text));
  if (guided) return guided.id;
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  let best: Entry | undefined;
  for (const e of entries) {
    const m = e.m.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (m.length >= 4 && /\d/.test(m) && /[a-z]/.test(m) && t.includes(` ${m} `) && (!best || m.length > best.m.length)) best = e;
  }
  return best && keyOf(best);
}

export interface ModelInfo { name: string; verdict: (revision: string) => Verdict; revisions: string[]; labelHint: string; guided: boolean; matches: (boardModel: string) => boolean }
export function modelInfo(model: string): ModelInfo | undefined {
  const m = MODELS.find((x) => x.id === model);
  if (m) return { name: m.name, revisions: Object.keys(m.revisions), labelHint: m.labelHint, guided: m.id !== 'other', matches: (b) => m.match.test(b), verdict: (r) => (Object.hasOwn(m.revisions, r) ? m.revisions[r]! : { status: 'unknown', summary: m.unknown, firmware: 'Depends on the version', wifi: 'Depends on the version', recovery: 'Depends on the version', sources: [] }) };
  const e = byKey.get(model);
  // OpenWrt sometimes names a board differently from its shop name, so catalogue routers are tied to their hardware address instead.
  return e && { name: nameOf(e), revisions: [], labelHint: 'Compare the model and version on its label.', guided: false, matches: () => true, verdict: () => catalogVerdict(e) };
}
export { OPENWRT_REVIEWED };
