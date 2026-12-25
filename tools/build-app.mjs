// Puts everything the app needs into one folder: the interface, the engine, the icons and the window.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { build } from 'esbuild';
import { build as vite } from 'vite';
rmSync('app', { recursive: true, force: true }); mkdirSync('app', { recursive: true });
await vite({ root: 'web', configFile: 'web/vite.config.ts', logLevel: 'warn' });
await build({ entryPoints: ['desktop/main.ts'], outfile: 'app/main.mjs', bundle: true, platform: 'node', format: 'esm', target: 'node24', external: ['electron'], minify: true, legalComments: 'none' });
cpSync('desktop/preload.cjs', 'app/preload.cjs'); cpSync('design/icons/png', 'app/icons', { recursive: true });
console.log('App built');
