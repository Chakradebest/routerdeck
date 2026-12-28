// From the app's own code to the pretend R8000: node test/flash-linux.mts BUNDLE PORT MAC FOLDER
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Firmware } from '../server/firmware.ts';
const [bundle, port, mac, folder] = process.argv.slice(2) as [string, string, string, string];
// Stands in for a terminal window with somebody who presses Enter.
const bin = join(folder, 'bin'); mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, 'qterminal'), '#!/bin/bash\n[ "$1" = -e ] && yes "" | bash -c "$2" > "$0.log" 2>&1\n'); chmodSync(join(bin, 'qterminal'), 0o755);
process.env.PATH = `${bin}:${process.env.PATH}`;
const data = join(folder, "data of somebody's"); mkdirSync(join(data, 'firmware'), { recursive: true });
const f = new Firmware(data, bundle);
console.log('ready:', JSON.stringify(f.state().ready));
await f.flash('openwrt', mac, port);
while (f.job?.phase === 'running') await new Promise((r) => setTimeout(r, 300));
console.log(f.job?.phase, f.job?.message);
process.exit(f.job?.phase === 'done' ? 0 : 1);
