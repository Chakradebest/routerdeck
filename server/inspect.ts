import { connect } from 'node:net';
import { value } from './hnap.ts';
import { guessModel, modelInfo } from './catalog.ts';
import type { FleetDevice } from './types.ts';

type Detected = NonNullable<FleetDevice['detected']>;
type Get = (path: string, init?: RequestInit) => Promise<string | undefined>;

async function readLimited(res: Response, limit = 64 * 1024): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); size += value.length;
  }
  await reader.cancel().catch(() => undefined);
  return Buffer.concat(chunks).subarray(0, limit).toString('utf8');
}

const getter = (origin: string): Get => async (path, init) => {
  try {
    const res = await fetch(origin + path, { ...init, redirect: 'manual', signal: AbortSignal.timeout(4000) });
    if (res.status === 401) return `realm:${res.headers.get('www-authenticate') ?? ''}`;
    return res.ok ? await readLimited(res) : undefined;
  } catch { return undefined; }
};

export function parseNetgear(text: string): Omit<Detected, 'at'> | undefined {
  const model = /^Model=(.+)$/m.exec(text)?.[1]?.trim();
  if (!model) return undefined;
  return { model, firmware: /^Firmware=(.+)$/m.exec(text)?.[1]?.trim(), method: 'Netgear currentsetting.htm' };
}
export function parseJnap(text: string): Omit<Detected, 'at'> | undefined {
  try {
    const o = (JSON.parse(text) as { output?: Record<string, unknown> }).output;
    if (typeof o?.modelNumber !== 'string') return undefined;
    const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
    return { model: o.modelNumber, revision: str(o.hardwareVersion), firmware: str(o.firmwareVersion), method: 'Linksys JNAP GetDeviceInfo' };
  } catch { return undefined; }
}
/** Older Cisco, Linksys and D-Link routers describe themselves through HNAP. */
export function parseHnap(text: string): Omit<Detected, 'at'> | undefined {
  const model = value(text, 'ModelName').slice(0, 60), vendor = value(text, 'VendorName').slice(0, 40);
  if (!/HNAP1/.test(text) || !model) return undefined;
  const cisco = /linksys|cisco/i.test(vendor);
  return { model: cisco ? model : `${vendor} ${model}`.trim(), firmware: value(text, 'FirmwareVersion').slice(0, 60) || undefined, method: cisco ? 'Linksys HNAP' : 'HNAP description' };
}
export function parseGeneric(text: string): Omit<Detected, 'at'> | undefined {
  const m = /(EA6900|E2500|E900|R8000P?|LV-(?:WR|AC|UE)\d+[A-Z]*|OpenWrt|LuCI|FreshTomato)/i.exec(text);
  return m ? { model: m[1], method: 'login page text' } : undefined;
}

/** Asks a device who it is, using only requests that need no login and change nothing. */
export async function identify(origin: string): Promise<Detected | undefined> {
  const get = getter(origin);
  const netgear = parseNetgear((await get('/currentsetting.htm')) ?? '');
  if (netgear) return { ...netgear, at: Date.now() };
  const jnap = parseJnap((await get('/JNAP/', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', 'x-jnap-action': 'http://linksys.com/jnap/core/GetDeviceInfo' } })) ?? '');
  if (jnap) return { ...jnap, at: Date.now() };
  const old = parseHnap((await get('/HNAP1/')) ?? '');
  if (old) return { ...old, at: Date.now() };
  const page = (await get('/')) ?? '', generic = parseGeneric(page);
  if (generic) return { ...generic, at: Date.now() };
  // Only the title and login prompt are used. Long pages mention other products.
  const label = `${/<title[^>]*>([^<]{0,200})/i.exec(page)?.[1] ?? ''} ${/^realm:.*/.exec(page)?.[0] ?? ''}`, guess = guessModel(label);
  return guess ? { model: modelInfo(guess)!.name, method: 'login page title', at: Date.now() } : undefined;
}

export const portOpen = (host: string, port: number, timeoutMs = 1500) => new Promise<boolean>((resolve) => {
  const socket = connect({ host, port });
  const done = (open: boolean) => { socket.destroy(); resolve(open); };
  socket.setTimeout(timeoutMs, () => done(false));
  socket.once('connect', () => done(true)).once('error', () => done(false));
});

/** Reads the short description a router publishes about itself through UPnP. */
export async function describeUpnp(ip: string, location: string): Promise<Omit<Detected, 'at'> | undefined> {
  let url: URL;
  try { url = new URL(location); } catch { return undefined; }
  if (url.protocol !== 'http:' || url.hostname !== ip) return undefined;
  const xml = (await getter(url.origin)(url.pathname + url.search)) ?? '', tag = (t: string) => new RegExp(`<${t}>([^<]{1,80})</${t}>`, 'i').exec(xml)?.[1]?.trim() ?? '';
  const model = [tag('manufacturer'), tag('modelName'), tag('modelNumber')].filter(Boolean).join(' ');
  return model ? { model, method: 'UPnP description' } : undefined;
}
