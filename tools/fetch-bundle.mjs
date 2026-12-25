// Collects the free software that travels inside the Windows installer. Netgear's own firmware and Npcap are
// not included: their licences do not allow others to pass them on.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { checkImage, PACKAGES, TOOL, VERSION } from '../server/firmware.ts';
const sha = (d) => createHash('sha256').update(d).digest('hex'), get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return Buffer.from(await r.arrayBuffer()); };
rmSync('bundle', { recursive: true, force: true }); mkdirSync('bundle', { recursive: true });
if (process.platform !== 'win32' && !process.argv.includes('--all')) { writeFileSync('bundle/README.txt', 'Installing firmware works from Windows only.\n'); process.exit(0); }
const api = 'https://sysupgrade.openwrt.org', body = JSON.stringify({ version: VERSION, target: 'bcm53xx/generic', profile: 'netgear_r8000', packages: PACKAGES, diff_packages: false, client: 'routerdeck/1.0' });
let reply;
for (let i = 0; i < 90; i++) { const r = await fetch(`${api}/api/v1/build`, { method: 'POST', body, headers: { 'content-type': 'application/json' } }); reply = await r.json(); if (r.status === 200) break; if (r.status !== 202) throw new Error(`Image service: ${r.status} ${reply.detail}`); await new Promise((x) => setTimeout(x, 10_000)); }
const image = reply.images.find((x) => x.type === 'chk'), data = await get(`${api}/store/${reply.request_hash}/${image.name}`);
if (sha(data) !== image.sha256 || !checkImage(data).ok) throw new Error('The OpenWrt image failed its checks');
writeFileSync('bundle/openwrt-r8000.chk', data);
const zip = await get(TOOL.url);
if (sha(zip) !== TOOL.zip) throw new Error('The installation tool failed its check');
writeFileSync('bundle/tool.zip', zip);
mkdirSync('bundle/tool');
execFileSync(`${process.env.SystemRoot}\\System32\\tar.exe`, ['-xf', 'bundle/tool.zip', '-C', 'bundle/tool']);
copyFileSync(`bundle/tool/${readdirSync('bundle/tool', { recursive: true, encoding: 'utf8' }).find((f) => /nmrpflash\.exe$/i.test(f))}`, 'bundle/nmrpflash.exe');
rmSync('bundle/tool.zip'); rmSync('bundle/tool', { recursive: true, force: true });
copyFileSync('server/platform/flash.ps1', 'bundle/flash.ps1');
writeFileSync('bundle/files.json', JSON.stringify({ openwrt: { file: 'openwrt-r8000.chk', sha: sha(data) }, tool: { file: 'nmrpflash.exe', sha: sha(readFileSync('bundle/nmrpflash.exe')) } }));
writeFileSync('bundle/LICENCES.txt', `OpenWrt ${VERSION} (GPL-2.0 and others). Source: https://github.com/openwrt/openwrt/tree/v${VERSION} and https://github.com/openwrt/packages\nBuilt by ${api}, request ${reply.request_hash}\nPackages: ${PACKAGES.join(' ')}\n\nnmrpflash 0.9.28 (GPL-3.0). Source: https://github.com/jclehner/nmrpflash/tree/v0.9.28\n`);
console.log('Bundle ready');
