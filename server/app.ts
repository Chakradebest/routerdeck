import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { Engine } from './engine.ts';
import { createApp } from './http.ts';
import { Store } from './store.ts';

export interface StartOptions { dataDir: string; webRoot: string; port?: number; bundleDir?: string; onShutdown: () => void; onPrefs?: (prefs: Prefs) => void; secrets?: Secrets }
/** Encryption by the operating system. Without it, passwords are never stored. */
export interface Secrets { encrypt(text: string): string; decrypt(data: string): string }
export interface Prefs { theme: string; mode: 'light' | 'dark' | 'auto'; level: 'simple' | 'pro'; icon: string; background: boolean; startup: boolean }
export const DEFAULT_PREFS: Prefs = { theme: 'fjord', mode: 'auto', level: 'simple', icon: 'signature', background: true, startup: false };

/** Starts the engine and its private address on this computer. Port 0 lets the system choose a free one. */
export async function start(o: StartOptions) {
  mkdirSync(o.dataDir, { recursive: true });
  const file = join(o.dataDir, 'access-token');
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('base64url'), { mode: 0o600 });
  const token = readFileSync(file, 'utf8').trim(), store = new Store(join(o.dataDir, 'routerdeck.sqlite')), engine = new Engine(store, o.dataDir, o.bundleDir);
  let port = 0;
  const server = createApp({ store, engine, token, port: () => port, webRoot: o.webRoot, onShutdown: o.onShutdown, onPrefs: o.onPrefs, secrets: o.secrets });
  // Loopback only: never reachable from other computers.
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(o.port ?? 0, '127.0.0.1', resolve); });
  port = (server.address() as AddressInfo).port;
  engine.start();
  return { port, engine, url: `http://127.0.0.1:${port}/login?t=${token}`, prefs: () => ({ ...DEFAULT_PREFS, ...store.setting<Partial<Prefs>>('prefs', {}) }), stop: () => { engine.stop(); server.close(); server.closeAllConnections(); store.db.close(); } };
}
