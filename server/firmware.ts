import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { powershellJson, run } from './platform/exec.ts';
import { RouterError } from './openwrt.ts';
import type { FleetDevice, WiredPort } from './types.ts';

/** The R8000 has its own image, with add-ons and a verified way back. Other models get the image that OpenWrt publishes. */
export const BOARD = 'U12H315T00_NETGEAR';
export const VERSION = '25.12.7';
export const PACKAGES = ['luci-ssl', 'adblock', 'luci-app-adblock', 'banip', 'luci-app-banip', 'luci-proto-wireguard', 'luci-proto-relay', 'relayd', 'tcpdump-mini', '-wpad-basic-mbedtls', 'wpad-mbedtls'];
const BUILDER = 'https://sysupgrade.openwrt.org';
/** Fixed downloads, checked by SHA-256 on 24 December 2026. */
const STOCK = { url: 'https://www.downloads.netgear.com/files/GDC/R8000/R8000-V1.0.5.88.zip', zip: '8f2e2d368f7f5f5cf86477ac83a4d261ddd0a138e7913027b6fefb5eeffe36f5', file: 'R8000-V1.0.5.88_10.1.88.chk', sha: '5c159e43b9f3ddec82fae236ff7c8552e47cf4641338d067177c3c9bf2bea9c4' };
const RELEASE = 'https://github.com/jclehner/nmrpflash/releases/download/v0.9.28/nmrpflash-0.9.28-';
export const TOOLS: Partial<Record<NodeJS.Platform, { url: string; zip: string }>> = {
  win32: { url: `${RELEASE}win32.zip`, zip: '779102f8ecc81706e98d85143dca72d9250c4b69ab4405c97ca0bd5c449c8dea' },
  // One file with everything inside, so Linux needs no network driver. Checked on 28 December 2026.
  linux: { url: `${RELEASE}linux-x86_64.zip`, zip: 'fbb954bee2d067ff523fe68b3633b4fa6253b50a2b3ea245d3f013c7e69b28bf' },
};
const TOOL_FILE = /^(.*[\\/])?nmrpflash(\.exe)?$/i;
const sha = (d: Uint8Array) => createHash('sha256').update(d).digest('hex');

function netgearChecksum(d: Uint8Array): number {
  let c0 = 0, c1 = 0;
  for (const x of d) { c0 = (c0 + x) >>> 0; c1 = (c1 + c0) >>> 0; }
  const fold = (c: number) => { const b = (c & 0xffff) + (c >>> 16); return ((b >>> 16) + b) & 0xffff; };
  return ((fold(c1) << 16) | fold(c0)) >>> 0;
}
/** Verifies a Netgear image completely: board, lengths and both internal checksums. */
export function checkImage(d: Buffer): { ok: boolean; board: string; reason?: string } {
  if (d.length < 64 || d.toString('latin1', 0, 4) !== '*#$^') return { ok: false, board: '', reason: 'This is not a Netgear firmware file.' };
  const head = d.readUInt32BE(4);
  if (head < 41 || head > 128) return { ok: false, board: '', reason: 'The file header is damaged.' };
  const board = d.toString('latin1', 40, head), body = d.subarray(head);
  if (board !== BOARD) return { ok: false, board, reason: `This file is for board ${board}, not for the R8000.` };
  if (d.readUInt32BE(24) + d.readUInt32BE(28) !== body.length) return { ok: false, board, reason: 'The file is incomplete.' };
  const header = Buffer.from(d.subarray(0, head)); header.writeUInt32BE(0, 36);
  if (netgearChecksum(header) !== d.readUInt32BE(36) || netgearChecksum(body) !== d.readUInt32BE(32)) return { ok: false, board, reason: 'The file is damaged.' };
  return { ok: true, board };
}

async function download(url: string, init?: RequestInit): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(300_000), headers: { 'user-agent': 'openwrt-image-request' }, ...init });
  if (!r.ok) throw new RouterError(`Download failed (${r.status}) from ${new URL(url).hostname}.`);
  return Buffer.from(await r.arrayBuffer());
}
/** Uses an unpacker that comes with the system. PowerShell's own breaks when two versions of it are installed. */
async function unzip(zip: string, to: string) {
  rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true });
  if (process.platform !== 'win32') {
    // Python comes with nearly every Linux desktop, unzip with most.
    for (const [program, args] of [['unzip', ['-q', '-o', zip, '-d', to]], ['python3', ['-I', '-m', 'zipfile', '-e', zip, to]]] as const) if ((await run(program, [...args], 120_000).catch(() => ({ code: 1 }))).code === 0) return;
    throw new RouterError('Could not unpack the download. Install "unzip" and try again.');
  }
  const { code, stderr } = await run(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', to], 60_000);
  if (code !== 0) throw new RouterError(`Could not unpack ${zip}: ${stderr.split('\n')[0]}`);
}

/** Terminals that can run one script. Their options differ, so each is known by name. */
const TERMINALS: [string, (script: string) => string[]][] = [
  ['qterminal', (s) => ['-e', `bash "${s}"`]], ['gnome-terminal', (s) => ['--', 'bash', s]], ['ptyxis', (s) => ['--', 'bash', s]], ['konsole', (s) => ['-e', 'bash', s]],
  ['xfce4-terminal', (s) => ['-x', 'bash', s]], ['mate-terminal', (s) => ['-x', 'bash', s]], ['lxterminal', (s) => ['-e', `bash "${s}"`]], ['x-terminal-emulator', (s) => ['-e', 'bash', s]], ['xterm', (s) => ['-e', 'bash', s]],
];
export const shellQuote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
function openTerminal(script: string) {
  const places = (process.env.PATH ?? '/usr/bin:/bin').split(':'), found = TERMINALS.find(([name]) => places.some((p) => existsSync(join(p, name))));
  if (!found) throw new RouterError('No terminal window was found on this computer. Install "xterm" and try again.');
  spawn(found[0], found[1](script), { detached: true, stdio: 'ignore' }).on('error', () => undefined).unref();
}

export type ImageKind = 'openwrt' | 'stock';
export interface FlashJob { kind: ImageKind; model?: string; phase: 'approve' | 'running' | 'done' | 'failed'; message: string; started: number }
export interface Check { id: string; ok: boolean; label: string; help: string; recovery: boolean }

export class Firmware {
  busy?: string; error?: string; job?: FlashJob; npcap = false;
  readonly dir: string; private files: Partial<Record<ImageKind | 'tool', { path: string; sha: string }>> = {};
  private bundle?: string;
  /** `bundleDir` holds the files that came with the installer, so nothing but Netgear's own firmware needs downloading. */
  constructor(dataDir: string, bundleDir?: string) { this.dir = join(dataDir, 'firmware'); this.bundle = bundleDir; this.load(); this.unpackBundle(); }

  private meta = () => join(this.dir, 'files.json');
  private load() {
    if (!existsSync(this.meta())) return;
    try { this.files = JSON.parse(readFileSync(this.meta(), 'utf8')) as Firmware['files']; } catch { this.files = {}; }
    for (const [k, f] of Object.entries(this.files)) {
      // The data folder may have moved since the file was stored.
      if (!existsSync(f.path)) f.path = join(this.dir, f.path.split(/[\\/]firmware[\\/]/).at(-1)!);
      if (!existsSync(f.path)) delete this.files[k as ImageKind];
    }
  }
  private unpackBundle() {
    const list = this.bundle && join(this.bundle, 'files.json');
    if (!list || !existsSync(list)) return;
    const want = JSON.parse(readFileSync(list, 'utf8')) as Record<'openwrt' | 'tool', { file: string; sha: string }>;
    for (const kind of ['openwrt', 'tool'] as const) {
      const path = join(this.bundle!, want[kind].file);
      if (this.files[kind] || !existsSync(path)) continue;
      const d = readFileSync(path);
      if (sha(d) === want[kind].sha && (kind === 'tool' || checkImage(d).ok)) this.files[kind] = { path, sha: want[kind].sha };
    }
  }
  private keep(kind: ImageKind | 'tool', path: string, digest: string) { this.files[kind] = { path, sha: digest }; writeFileSync(this.meta(), JSON.stringify(this.files)); }
  readonly possible = process.platform === 'win32' || (process.platform === 'linux' && process.arch === 'x64');
  /** Only Windows needs this driver. */
  readonly needsNpcap = process.platform === 'win32';
  checkNpcap() { if (!this.needsNpcap) { this.npcap = true; return; } this.npcap = existsSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'wpcap.dll')) || existsSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'SysWOW64', 'wpcap.dll')); }

  /** Fetches everything needed, checks each file, and changes nothing on any router. */
  async prepare() {
    if (this.busy) throw new RouterError('Already preparing.');
    this.error = undefined;
    mkdirSync(this.dir, { recursive: true });
    try {
      if (!this.files.openwrt) { this.busy = 'Asking OpenWrt to build the image with your add-ons'; await this.buildOpenWrt(); }
      if (!this.files.stock) {
        this.busy = 'Downloading Netgear\'s own firmware, for the way back';
        const zip = await download(STOCK.url), at = join(this.dir, 'stock.zip');
        if (sha(zip) !== STOCK.zip) throw new RouterError('Netgear\'s file differs from the one that was checked. It was not kept.');
        writeFileSync(at, zip); await unzip(at, join(this.dir, 'stock')); rmSync(at);
        this.accept('stock', join(this.dir, 'stock', STOCK.file), STOCK.sha);
      }
      await this.prepareTool();
    } catch (e) { this.error = (e as Error).message; throw e; } finally { this.busy = undefined; this.checkNpcap(); }
  }
  async prepareTool() {
      mkdirSync(this.dir, { recursive: true });
      if (!this.files.tool) {
        this.busy = 'Downloading the installation tool';
        try {
        const source = TOOLS[process.platform];
        if (!source) throw new RouterError('Installing firmware works from Windows and Linux only.');
        const zip = await download(source.url), at = join(this.dir, 'tool.zip'), to = join(this.dir, 'tool');
        if (sha(zip) !== source.zip) throw new RouterError('The installation tool differs from the one that was checked. It was not kept.');
        writeFileSync(at, zip); await unzip(at, to); rmSync(at);
        const exe = readdirSync(to, { recursive: true, encoding: 'utf8' }).find((f) => TOOL_FILE.test(f));
        if (!exe) throw new RouterError('The installation tool is missing from its archive.');
        const path = join(to, exe); this.keep('tool', path, sha(readFileSync(path)));
        } finally { this.busy = undefined; }
      }
  }
  private accept(kind: ImageKind, path: string, expected: string) {
    const d = readFileSync(path), c = checkImage(d);
    if (sha(d) !== expected || !c.ok) { rmSync(path, { force: true }); throw new RouterError(c.reason ?? 'The file does not match its checksum.'); }
    this.keep(kind, path, expected);
  }
  private async buildOpenWrt() {
    type Reply = { request_hash?: string; detail?: string; images?: { name: string; type: string; sha256: string }[] };
    const body = JSON.stringify({ version: VERSION, target: 'bcm53xx/generic', profile: 'netgear_r8000', packages: PACKAGES, diff_packages: false, client: 'routerdeck/0.4' });
    for (let i = 0; i < 90; i++) {
      const r = await fetch(`${BUILDER}/api/v1/build`, { method: 'POST', body, headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(60_000) });
      const j = await r.json() as Reply;
      if (r.status === 202) { await new Promise((x) => setTimeout(x, 10_000)); continue; }
      const image = j.images?.find((x) => x.type === 'chk');
      if (r.status !== 200 || !image || !j.request_hash || !/^[\w.-]+$/.test(image.name) || !/^\w+$/.test(j.request_hash)) throw new RouterError(`OpenWrt could not build the image: ${j.detail ?? r.status}.`);
      const path = join(this.dir, 'openwrt-r8000.chk');
      writeFileSync(path, await download(`${BUILDER}/store/${j.request_hash}/${image.name}`));
      this.accept('openwrt', path, image.sha256);
      return;
    }
    throw new RouterError('OpenWrt is still building the image. Try again in a few minutes.');
  }

  /** Every condition that must hold. The identity check is waived only for going back to Netgear's firmware, when a broken router cannot answer. */
  checks(d: FleetDevice | undefined, ports: WiredPort[], internetVia: string | undefined, mac: string | undefined): Check[] {
    const port = ports.find((p) => p.connected), fresh = d?.detected?.model === 'R8000' && Date.now() - d.detected.at < 24 * 3_600_000;
    return [
      { id: 'files', ok: Boolean(this.files.openwrt && this.files.stock && this.files.tool), label: 'Firmware files are ready and checked', help: 'Press Prepare files.', recovery: true },
      ...(this.needsNpcap ? [{ id: 'npcap', ok: this.npcap, label: 'Npcap is installed', help: 'The tool needs this free network driver. Install it from npcap.com and leave "WinPcap API-compatible Mode" ticked.', recovery: true }] : []),
      { id: 'identity', ok: fresh && d?.revision === 'R8000' && d.spare, label: 'The router identified itself as an R8000 today', help: 'On the Routers page, choose R8000, tick "This is a spare router" and press Inspect.', recovery: false },
      { id: 'known', ok: mac !== undefined, label: 'Its hardware address is known, so no other device can be touched', help: 'Inspect the router once while it works.', recovery: true },
      { id: 'cable', ok: port !== undefined, label: 'A cable connects this PC to the router', help: 'Use the LAN port marked 1.', recovery: false },
      { id: 'route', ok: internetVia !== undefined && internetVia !== port?.name, label: 'This PC\'s internet does not use that cable', help: 'Do step 1 on Connect a router.', recovery: false },
    ];
  }

  async flash(kind: ImageKind, mac: string, port: string) {
    if (!this.possible) throw new RouterError('Installing firmware works from Windows and Linux only.');
    if (this.job && ['approve', 'running'].includes(this.job.phase)) throw new RouterError('An installation is already running.');
    const image = this.files[kind], tool = this.files.tool;
    if (!image || !tool) throw new RouterError('Prepare the files first.');
    if (!checkImage(readFileSync(image.path)).ok) throw new RouterError('The firmware file changed since it was checked. Prepare the files again.');
    await this.send(kind, image, mac, port);
  }
  /** Sends one checked file to one hardware address. Every model goes through here. */
  async send(kind: ImageKind, image: { path: string; sha: string }, mac: string, port: string, model?: string) {
    if (!this.possible) throw new RouterError('Installing firmware works from Windows and Linux only.');
    if (this.job && ['approve', 'running'].includes(this.job.phase)) throw new RouterError('An installation is already running.');
    const tool = this.files.tool;
    if (!tool) throw new RouterError('Prepare the files first.');
    // Checked again now, in case a file changed on disk since it was downloaded.
    if (sha(readFileSync(image.path)) !== image.sha) throw new RouterError('The firmware file changed since it was checked. Prepare the files again.');
    if (sha(readFileSync(tool.path)) !== tool.sha) throw new RouterError('The installation tool changed since it was checked. Prepare the files again.');
    if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) throw new RouterError('The router\'s hardware address is not valid.');
    const linux = process.platform === 'linux';
    if (linux && !/^[A-Za-z0-9._-]+$/.test(port)) throw new RouterError('The network port has an unexpected name.');
    const adapter = linux ? { mac: '' } : await powershellJson<{ mac: string }>(`@{ mac="$((Get-NetAdapter -Name '${port.replaceAll("'", "''")}').MacAddress)" } | ConvertTo-Json`);
    const name = linux ? 'flash.sh' : 'flash.ps1', result = join(this.dir, 'result.txt'), script = this.bundle && existsSync(join(this.bundle, name)) ? join(this.bundle, name) : join(dirname(fileURLToPath(import.meta.url)), 'platform', name);
    rmSync(result, { force: true });
    const job: FlashJob = { kind, model, phase: 'approve', message: linux ? 'A terminal window asks for your password.' : 'Windows asks for permission. Choose Yes.', started: Date.now() };
    this.job = job;
    if (linux) {
      const start = join(this.dir, 'start.sh');
      try {
        writeFileSync(start, `#!/bin/bash\nexec bash ${[script, tool.path, tool.sha, image.path, image.sha, mac, port, result].map(shellQuote).join(' ')}\n`, { mode: 0o700 });
        openTerminal(start);
      } catch (e) { job.phase = 'failed'; job.message = (e as Error).message; return; }
      this.watch(job, result);
      return;
    }
    const quoted = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `"${script}"`, '-Tool', `"${tool.path}"`, '-Image', `"${image.path}"`, '-Sha', image.sha, '-Mac', mac, '-AdapterMac', adapter.mac, '-Result', `"${result}"`].join(' ').replaceAll("'", "''");
    const { code } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; Start-Process powershell.exe -Verb RunAs -ArgumentList '${quoted}'`], 120_000).catch(() => ({ code: 1 }));
    if (code !== 0) { job.phase = 'failed'; job.message = 'Permission was not given. Nothing was sent to the router.'; return; }
    this.watch(job, result);
  }
  private watch(job: FlashJob, result: string) {
    job.phase = 'running'; job.message = 'Follow the separate window that opened.';
    void (async () => {
      while (job.phase === 'running' && Date.now() - job.started < 40 * 60_000) {
        await new Promise((r) => setTimeout(r, 1000));
        if (!existsSync(result)) continue;
        const text = readFileSync(result, 'utf8').replace(/^\uFEFF/, '').trim();
        if (text === '') continue;
        job.phase = text === '0' ? 'done' : 'failed';
        job.message = text === '0' ? 'The router accepted the firmware.' : text === 'adapter' ? 'The tool could not find the network port. Nothing was sent.' : text === 'changed' ? 'The file changed at the last moment. Nothing was sent.' : text === 'denied' ? 'Permission was not given. Nothing was sent to the router.' : text === 'stopped' ? 'The window was closed before it finished.' : 'The tool stopped before finishing. Read "If it fails" below, then try again.';
      }
      if (job.phase === 'running') { job.phase = 'failed'; job.message = 'No result after 40 minutes. Check the separate window.'; }
    })();
  }
  state = () => ({ possible: this.possible, ready: { openwrt: Boolean(this.files.openwrt), stock: Boolean(this.files.stock), tool: Boolean(this.files.tool) }, busy: this.busy, error: this.error, job: this.job, version: VERSION, npcap: this.npcap });
}
