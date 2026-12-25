import type { AppState as EngineState } from '../../server/engine.ts';
import type { Prefs } from '../../server/app.ts';
export type { Prefs };
export type AppState = EngineState & { prefs: Prefs; canRemember: boolean; remembered: string[] };
export interface History { internet: { ts: number; ms: number | null; lost: number }[]; gateway: { ts: number; ms: number | null; lost: number }[]; traffic: { ts: number; rx: number; tx: number }[] }

export async function api<T = { ok: true }>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers: { 'x-routerdeck': '1' }, body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body) });
  } catch { throw new Error('RouterDeck has stopped. Close this window and open the app again.'); }
  const data = await res.json() as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}).`);
  return data;
}
export const bits = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} Mbps` : n >= 1e3 ? `${(n / 1e3).toFixed(0)} kbps` : `${n.toFixed(0)} bps`);
export const millis = (n?: number | null) => (n == null ? '–' : n === 0 ? '0 ms' : `${n < 10 ? n.toFixed(1) : n.toFixed(0)} ms`);
export const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const when = (t: number) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
