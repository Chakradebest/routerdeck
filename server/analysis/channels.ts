import type { AccessPoint, BandAnalysis, ChannelScore, WifiInterface } from '../types.ts';

/** 80 MHz blocks. DFS blocks share spectrum with radar, so access points may have to leave them. */
const BLOCKS_5GHZ: { channels: number[]; dfs: boolean }[] = [
  { channels: [36, 40, 44, 48], dfs: false },
  { channels: [52, 56, 60, 64], dfs: true },
  { channels: [100, 104, 108, 112], dfs: true },
  { channels: [116, 120, 124, 128], dfs: true },
  { channels: [132, 136, 140, 144], dfs: true },
  { channels: [149, 153, 157, 161], dfs: false },
];
const blockOf = (ch: number) => BLOCKS_5GHZ.find((b) => b.channels.includes(ch));

/** How much two primary channels share spectrum, 0..1. */
export function overlap(band: string, a: number, b: number): number {
  if (band === '2.4 GHz') return Math.max(0, 1 - Math.abs(a - b) / 5);
  if (a === b) return 1;
  // Windows does not report channel width. 80 MHz is assumed, the usual 5 GHz default.
  const block = blockOf(a);
  return block !== undefined && block === blockOf(b) ? 0.8 : 0;
}

/** Signal % maps linearly to -100..-50 dBm. Load grows with received amplitude, so strong neighbours dominate. */
const weight = (signalPct: number) => 10 ** ((signalPct - 100) / 40);

/** Routers number their radios next to their LAN address, sometimes with the "locally administered" bit set. */
function sameRouter(bssid: string, routerMac: string): boolean {
  const p = (m: string) => m.split(':').map((x) => Number.parseInt(x, 16));
  const a = p(bssid), b = p(routerMac);
  return a.length === 6 && b.length === 6 && (a[0]! & 0xfd) === (b[0]! & 0xfd) && [1, 2, 3, 4].every((i) => a[i] === b[i]) && Math.abs(a[5]! - b[5]!) <= 15;
}

/** Network names that belong to this home: the connected one plus every name the main router itself broadcasts. */
export function ownNetworks(aps: AccessPoint[], wifi?: WifiInterface, gatewayMac?: string): Set<string> {
  const names = new Set<string>();
  if (wifi?.ssid) names.add(wifi.ssid);
  if (gatewayMac) for (const a of aps) if (a.ssid && sameRouter(a.bssid, gatewayMac)) names.add(a.ssid);
  return names;
}

export function analyseBand(band: string, aps: AccessPoint[], own?: WifiInterface, ownNames: Set<string> = ownNetworks(aps, own)): BandAnalysis {
  const isOwn = (a: AccessPoint) => ownNames.has(a.ssid);
  const mine = aps.filter((a) => a.band === band && isOwn(a)).sort((a, b) => b.signalPct - a.signalPct);
  const others = aps.filter((a) => a.band === band && !isOwn(a));
  const current = own?.band === band ? own.channel : mine[0]?.channel;
  const candidates = band === '2.4 GHz' ? [1, 6, 11] : BLOCKS_5GHZ.map((b) => b.channels[0]!);
  const covered = (ch: number) => candidates.includes(ch) || (band === '5 GHz' && blockOf(ch) !== undefined);
  if (current !== undefined && !covered(current)) candidates.push(current);

  const scores: ChannelScore[] = candidates.map((channel) => {
    const hits = others.filter((a) => overlap(band, channel, a.channel) > 0);
    return {
      channel, networks: hits.length, dfs: band === '5 GHz' && (blockOf(channel)?.dfs ?? false),
      load: Number(hits.reduce((s, a) => s + weight(a.signalPct) * overlap(band, channel, a.channel), 0).toFixed(3)),
    };
  }).sort((a, b) => a.channel - b.channel);

  const same = (ch: number) => ch === current || (current !== undefined && band === '5 GHz' && blockOf(ch) !== undefined && blockOf(ch) === blockOf(current));
  const best = [...scores].filter((s) => !s.dfs).sort((a, b) => a.load - b.load)[0];
  const now = scores.find((s) => same(s.channel));
  let recommendation = 'None of your own networks was found on this band.';
  let actionable = false;
  if (current !== undefined && now && best) {
    actionable = !same(best.channel) && now.load - best.load > 0.1 && best.load < now.load * 0.6;
    recommendation = actionable
      ? `Channel ${best.channel} has clearly less competing signal than channel ${current}. Consider changing it in your router's own settings.`
      : `Stay on channel ${current}. No other non-DFS channel is clearly better from this location.`;
  }
  const interferers = current === undefined ? [] : others
    .filter((a) => overlap(band, current, a.channel) > 0)
    .sort((a, b) => b.signalPct - a.signalPct)
    .map(({ ssid, channel, signalPct }) => ({ ssid: ssid || '(hidden)', channel, signalPct }));
  const ownChannels = [...new Set(mine.map((a) => a.channel))].sort((a, b) => a - b);
  return { band, scores, current, ownChannels, best: best?.channel, recommendation, actionable, interferers };
}
