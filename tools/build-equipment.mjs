// Joins tools/lists/equipment.txt with OpenWrt's table, so each device shows which of its versions OpenWrt supports.
import { readFileSync, writeFileSync } from 'node:fs';
const toh = JSON.parse(readFileSync('server/data/catalog.json', 'utf8')).openwrt;
export const flat = (s) => s.toLowerCase().replaceAll('+', 'plus').replaceAll('²', '2').replaceAll('³', '3').replace(/[^a-z0-9]+/g, '');
// The same product under the name OpenWrt uses. Kits are matched to the router inside them.
const ALIAS = { 'MikroTik hAP ac²': ['MikroTik hap ac2RBD52G-5HacD2HnD-TC (hAP ac²)'], 'MikroTik RB5009': ['RB5009UG+S+IN', 'RB5009UPr+S+IN'], 'Ubiquiti UniFi U6+': ['UniFi 6 Plus'], 'Ubiquiti EdgeRouter X': ['EdgeRouter X (ER-X)'], 'Ubiquiti LiteAP AC': ['LiteAP AC LAP-120', 'LiteAP AC'], 'Linksys Velop MX4200': ['MX4200'], 'Linksys Velop MX5300': ['MX5300'], 'TP-Link Omada ER605': ['ER605'], 'TP-Link Archer AX55': ['AX55'], 'TP-Link Deco M4': ['Deco M4R'], 'Xiaomi Mi Wi-Fi Range Extender AC1200': ['Mi WiFi Range Extender AC1200', 'Mi WiFi Range Extender AC1200 RA75'], 'NETGEAR Orbi RBK50': ['RBR50'], 'NETGEAR Orbi RBK752': ['RBR750'], 'NETGEAR Orbi RBK852': ['RBR850'] };
const out = [];
for (const line of readFileSync('tools/lists/equipment.txt', 'utf8').split(/\r?\n/)) {
  if (!line.trim() || line.startsWith('#')) continue;
  const [b, k, a, models] = line.split('|').map((x) => x.trim());
  if (!['router', 'mesh', 'extender', 'ap', 'switch'].includes(k) || !['web', 'app', 'both', 'controller', 'none', 'unsure'].includes(a)) throw new Error(line);
  for (const m of models.split(',').map((x) => x.trim())) {
    if (out.some((x) => flat(x.b + x.m) === flat(b + m))) throw new Error(`Twice: ${b} ${m}`);
    const names = (ALIAS[`${b} ${m}`] ?? [m]).map(flat);
    const o = toh.filter((e) => flat(e.b).slice(0, 4) === flat(b).slice(0, 4) && names.includes(flat(e.m))).map((e) => ({ v: e.v === '-' ? '' : e.v, r: e.r === '-' ? '' : e.r, no: e.no, p: e.p }));
    if (ALIAS[`${b} ${m}`] && !o.length) console.warn('Alias without a match:', b, m);
    out.push({ b, m, k, a, o });
  }
}
writeFileSync('server/data/equipment.json', JSON.stringify(out));
console.log(out.length, 'devices,', out.filter((x) => x.o.length).length, 'known to OpenWrt', Object.entries(Object.groupBy(out, (x) => x.k)).map(([k, v]) => `${k} ${v.length}`).join(', '));
