import type { AppState } from './engine.ts';

const cell = (s: unknown) => String(s ?? '-').replace(/[\r\n]+/g, ' ').replaceAll('|', '\\|');
const ms = (n?: number) => (n === undefined ? '-' : `${n.toFixed(1)} ms`);

/** Builds a Markdown report from live state. With `redact`, names and addresses are removed so it can be shared. */
export function buildReport(s: AppState, redact: boolean): string {
  const hide = (v: string | undefined, kind: string) => (redact ? `[${kind}]` : cell(v));
  const scrub = (v: string | undefined) => {
    if (!redact || !v) return cell(v);
    return cell(v).replace(/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '[mac]').replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[ip]');
  };
  const L: string[] = [`# Network report`, '', `Generated ${new Date(s.now).toISOString()}${redact ? '. Names and addresses removed.' : '. Contains private network details.'}`, '', '## Security', ''];
  for (const f of s.findings) L.push(`- **${f.severity.toUpperCase()}: ${cell(f.title)}.** ${scrub(f.evidence)}${f.advice ? ` ${f.advice}` : ''}`);
  if (!s.upnpScanned) L.push('- UPnP was not checked. Run a network scan to include it.');
  L.push('', '## Stability, last hour', '', '| Target | Samples | Loss | Average | 95th percentile | Jitter | Verdict |', '|---|---|---|---|---|---|---|');
  for (const x of [s.stability.gateway, s.stability.internet]) L.push(`| ${x.target} | ${x.sent} | ${x.lossPct.toFixed(1)}% | ${ms(x.avgMs)} | ${ms(x.p95Ms)} | ${ms(x.jitterMs)} | ${x.verdict} |`);
  L.push('', '## Wi-Fi', '', s.wifi ? `Connected to ${hide(s.wifi.ssid, 'network')} on ${s.wifi.band ?? '-'}, channel ${s.wifi.channel ?? '-'}, signal ${s.wifi.signalPct ?? '-'}%.` : 'No Wi-Fi interface.', '');
  for (const b of s.bands) L.push(`- **${b.band}:** ${b.recommendation}`);
  L.push('', '## Devices', '', '| Name | IP | MAC | Online |', '|---|---|---|---|');
  for (const d of s.devices) L.push(`| ${hide(d.label ?? d.name, 'name')} | ${hide(d.ip, 'ip')} | ${hide(d.mac, 'mac')} | ${d.online ? 'yes' : 'no'} |`);
  L.push('', '## Router fleet', '', '| Router | Revision | Status | Recommended firmware |', '|---|---|---|---|');
  for (const f of s.fleet) L.push(`| ${f.name} | ${f.revision || 'not verified'} | ${f.verdict.status} | ${cell(f.verdict.firmware)} |`);
  L.push('', 'Channel load assumes 80 MHz channels on 5 GHz. Bandwidth figures cover this PC only.', '');
  return L.join('\n');
}
