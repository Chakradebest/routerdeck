/** Runs the engine without the desktop window, for development. */
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from './app.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const app = await start({ dataDir: resolve(process.env.ROUTERDECK_DATA ?? join(root, 'data')), webRoot: join(root, 'app', 'web'), port: Number(process.env.ROUTERDECK_PORT ?? 47801), bundleDir: join(root, 'bundle'), onShutdown: () => stop() });
const stop = () => { app.stop(); process.exit(0); };
console.log(`Listening on port ${app.port}`);
process.on('SIGINT', stop); process.on('SIGTERM', stop);
