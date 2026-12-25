import { app, BrowserWindow, ipcMain, Menu, nativeImage, nativeTheme, safeStorage, shell, Tray } from 'electron';
import { cpSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start, type Prefs } from '../server/app.ts';

const here = dirname(fileURLToPath(import.meta.url)), smoke = process.argv.includes('--smoke');
if (smoke) app.setPath('userData', join(app.getPath('temp'), `routerdeck-smoke-${process.pid}`));
let win: BrowserWindow | undefined, tray: Tray | undefined, quitting = false;
let service: Awaited<ReturnType<typeof start>> | undefined;
const icon = (name: string) => nativeImage.createFromPath(join(here, 'icons', `${/^[a-z]+$/.test(name) && existsSync(join(here, 'icons', `${name}.png`)) ? name : 'signature'}.png`));

/** Versions before 1.0 kept their data next to the app. It is copied once, and the old copy is left alone. */
function moveOldData(to: string) {
  const old = join(homedir(), 'Apps', 'RouterDeck', 'data');
  if (!smoke && !existsSync(to) && existsSync(join(old, 'routerdeck.sqlite'))) cpSync(old, to, { recursive: true });
}
function applyPrefs(p: Prefs) {
  win?.setIcon?.(icon(p.icon));
  tray?.setImage(icon(p.icon).resize({ width: 16, height: 16, quality: 'best' }));
  if (process.platform === 'darwin') app.dock?.setIcon(icon(p.icon));
  if (app.isPackaged && process.platform !== 'linux') app.setLoginItemSettings({ openAtLogin: p.startup, args: ['--hidden'] });
}
function show() { if (!win) createWindow(); else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } }

function createWindow() {
  const mac = process.platform === 'darwin', prefs = service!.prefs();
  win = new BrowserWindow({
    width: 1180, height: 780, minWidth: 420, minHeight: 520, show: false, title: 'RouterDeck', icon: icon(prefs.icon), backgroundColor: nativeTheme.shouldUseDarkColors ? '#17181b' : '#eef3f6',
    titleBarStyle: mac ? 'hiddenInset' : 'hidden', ...(mac ? {} : { titleBarOverlay: { color: '#00000000', symbolColor: '#808080', height: 40 } }),
    webPreferences: { preload: join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  const origin = new URL(service!.url).origin;
  // Links open in the normal browser. The window itself can only ever show the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (new URL(url).origin !== origin) { e.preventDefault(); if (/^https?:/.test(url)) void shell.openExternal(url); } });
  win.webContents.session.setPermissionRequestHandler((_w, permission, done) => done(permission === 'clipboard-sanitized-write'));
  win.on('close', (e) => { if (!quitting && !smoke && service!.prefs().background) { e.preventDefault(); win?.hide(); } });
  win.on('closed', () => { win = undefined; });
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden') && !smoke) win?.show(); });
  void win.loadURL(service!.url);
}

/** Used by the automated builds: starts the real app, waits for real network data, prints it and leaves. */
async function smokeTest() {
  const js = <T>(code: string) => win!.webContents.executeJavaScript(code) as Promise<T>;
  let state: Record<string, unknown> = {};
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    state = await js<Record<string, unknown>>(`fetch('/api/state').then(r=>r.json()).then(s=>({system:s.system,network:!!s.network,gateway:!!s.network?.gateway,gatewayMac:!!s.network?.gatewayMac,neighbours:s.devices.length,dns:s.network?.dns?.length??0,ports:s.ports.map(p=>p.name),networkError:s.networkError,wifiError:s.wifiError,sent:s.stability.internet.sent,rate:!!s.rate,firewall:s.network?.firewall??[],catalog:s.catalog.routers,page:document.querySelector('main')?.innerText.slice(0,60)}))`).catch((e: Error) => ({ error: e.message }));
    if (state.network && Number(state.sent) >= 2 && state.page && state.rate) break;
  }
  const ok = state.network === true && state.gateway === true && Boolean(state.page) && Number(state.catalog) > 1500;
  console.log(`SMOKE ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(state)}`);
  service?.stop(); app.exit(ok ? 0 : 1);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('activate', show);
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { service?.stop(); service = undefined; });
  app.on('window-all-closed', () => { if (!service?.prefs().background) app.quit(); });
  ipcMain.on('frame', (_e, symbolColor: unknown) => { if (typeof symbolColor === 'string' && /^#[0-9a-f]{6}$/i.test(symbolColor) && process.platform !== 'darwin') win?.setTitleBarOverlay({ color: '#00000000', symbolColor, height: 40 }); });
  void app.whenReady().then(async () => {
    const dataDir = join(app.getPath('userData'), 'data'), resources = app.isPackaged ? process.resourcesPath : join(here, '..');
    moveOldData(dataDir);
    service = await start({ dataDir, webRoot: join(here, 'web'), bundleDir: join(resources, 'bundle'), onShutdown: () => app.quit(), onPrefs: applyPrefs,
      ...(safeStorage.isEncryptionAvailable() ? { secrets: { encrypt: (t: string) => safeStorage.encryptString(t).toString('base64'), decrypt: (d: string) => safeStorage.decryptString(Buffer.from(d, 'base64')) } } : {}) });
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
    createWindow();
    if (smoke) { void smokeTest(); return; }
    tray = new Tray(icon(service.prefs().icon).resize({ width: 16, height: 16, quality: 'best' }));
    tray.setToolTip('RouterDeck');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open RouterDeck', click: show }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }]));
    tray.on('click', show);
    applyPrefs(service.prefs());
  }).catch((e: Error) => { console.error(e); app.exit(1); });
}
