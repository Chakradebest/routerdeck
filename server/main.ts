import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './store.ts';
import { Engine } from './engine.ts';
import { createApp } from './http.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = resolve(process.env.ROUTERDECK_DATA ?? join(root, 'data'));
const port = Number(process.env.ROUTERDECK_PORT ?? 47800);
mkdirSync(dataDir, { recursive: true });

const tokenFile = join(dataDir, 'access-token');
if (!existsSync(tokenFile)) writeFileSync(tokenFile, randomBytes(32).toString('base64url'), { mode: 0o600 });
const token = readFileSync(tokenFile, 'utf8').trim();

const store = new Store(join(dataDir, 'routerdeck.sqlite'));
const engine = new Engine(store, dataDir);
const shutdown = () => { engine.stop(); server.close(); store.db.close(); process.exit(0); };
const server = createApp({ store, engine, token, port, webRoot: join(root, 'dist'), onShutdown: shutdown });
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. RouterDeck may already be running.` : e.message);
  process.exit(1);
});
// Loopback only: the interface is never reachable from other machines.
server.listen(port, '127.0.0.1', () => { engine.start(); console.log(`RouterDeck is listening on http://127.0.0.1:${port}`); });
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
