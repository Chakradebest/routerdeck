import { connect } from 'node:net';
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
  const generic = parseGeneric((await get('/')) ?? '');
  return generic ? { ...generic, at: Date.now() } : undefined;
}

export const portOpen = (host: string, port: number, timeoutMs = 1500) => new Promise<boolean>((resolve) => {
  const socket = connect({ host, port });
  const done = (open: boolean) => { socket.destroy(); resolve(open); };
  socket.setTimeout(timeoutMs, () => done(false));
  socket.once('connect', () => done(true)).once('error', () => done(false));
});
