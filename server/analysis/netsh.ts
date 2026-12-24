import type { AccessPoint, WifiInterface } from '../types.ts';

const field = (line: string): [string, string] | undefined => {
  const m = /^\s*(.+?)\s*: (.*)$/.exec(line) ?? /^\s*(.+?)\s*:$/.exec(line);
  return m ? [m[1]!.trim(), (m[2] ?? '').trim()] : undefined;
};
const num = (v: string): number | undefined => {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : undefined;
};

export function parseInterfaces(text: string): WifiInterface[] {
  const out: WifiInterface[] = [];
  for (const line of text.split(/\r?\n/)) {
    const f = field(line);
    if (!f) continue;
    const [key, value] = f;
    if (key === 'Name') { out.push({ name: value, state: 'unknown' }); continue; }
    const w = out.at(-1);
    if (!w) continue;
    if (key === 'State') w.state = value;
    else if (key === 'SSID') w.ssid = value;
    else if (key === 'AP BSSID' || key === 'BSSID') w.bssid = value.toLowerCase();
    else if (key === 'Band') w.band = value;
    else if (key === 'Channel') w.channel = num(value);
    else if (key === 'Radio type') w.radio = value;
    else if (key === 'Authentication') w.authentication = value;
    else if (key.startsWith('Receive rate')) w.rxMbps = num(value);
    else if (key.startsWith('Transmit rate')) w.txMbps = num(value);
    else if (key === 'Signal') w.signalPct = num(value);
    else if (key === 'Rssi') w.rssi = num(value);
  }
  return out;
}

/** Older Windows builds omit the "Band" line, so it is inferred from the channel. 6 GHz cannot be inferred. */
export const bandOf = (channel: number): string => (channel <= 14 ? '2.4 GHz' : '5 GHz');

export function parseNetworks(text: string): AccessPoint[] {
  const out: AccessPoint[] = [];
  let ssid = '', authentication = '', encryption = '';
  let ap: AccessPoint | undefined;
  for (const line of text.split(/\r?\n/)) {
    const f = field(line);
    if (!f) continue;
    const [key, value] = f;
    if (/^SSID \d+$/.test(key)) { ssid = value; authentication = encryption = ''; ap = undefined; }
    else if (key === 'Authentication') authentication = value;
    else if (key === 'Encryption') encryption = value;
    else if (/^BSSID \d+$/.test(key)) {
      ap = { ssid, bssid: value.toLowerCase(), authentication, encryption, signalPct: 0, radio: '', band: '', channel: 0 };
      out.push(ap);
    } else if (ap) {
      if (key === 'Signal') ap.signalPct = num(value) ?? 0;
      else if (key === 'Radio type') ap.radio = value;
      else if (key === 'Band') ap.band = value;
      else if (key === 'Channel') { ap.channel = num(value) ?? 0; ap.band ||= bandOf(ap.channel); }
    }
  }
  return out.filter((a) => a.channel > 0);
}
