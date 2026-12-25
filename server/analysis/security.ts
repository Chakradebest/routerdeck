import type { AccessPoint, DnsReport, Finding, NetworkInfo, WifiInterface } from '../types.ts';

export interface SecurityInput {
  wifi?: WifiInterface; aps: AccessPoint[]; network?: NetworkInfo; dns?: DnsReport;
  upnpGateways?: string[];
}

type Strength = { rank: number; label: string };
export function authStrength(auth: string): Strength {
  const a = auth.toLowerCase();
  if (a.includes('wpa3') || a.includes('owe')) return { rank: 3, label: 'strong' };
  if (a.includes('wpa2')) return { rank: 2, label: 'acceptable' };
  if (a.includes('wpa')) return { rank: 1, label: 'obsolete' };
  return { rank: 0, label: 'none' };
}

export function securityFindings(i: SecurityInput): Finding[] {
  const out: Finding[] = [];
  const auth = i.wifi?.authentication;
  if (auth) {
    const s = authStrength(auth);
    const evidence = `Your computer reports "${auth}" for the network this PC is using.`;
    if (s.rank === 0) out.push({ id: 'wifi-auth', severity: 'critical', title: 'Wi-Fi has no effective encryption', evidence, advice: 'Switch the network to WPA2 or WPA3 in the router\'s own settings.' });
    else if (s.rank === 1) out.push({ id: 'wifi-auth', severity: 'critical', title: 'Wi-Fi uses obsolete WPA', evidence, advice: 'Switch to WPA2-AES or WPA3 in the router\'s own settings.' });
    else if (s.rank === 2) out.push({ id: 'wifi-auth', severity: 'info', title: 'Wi-Fi uses WPA2', evidence, advice: 'This is acceptable with a long, unique password. Use WPA3 or WPA2/WPA3 mixed mode if the router offers it.' });
    else out.push({ id: 'wifi-auth', severity: 'good', title: 'Wi-Fi uses strong security', evidence });

    const weaker = i.aps.filter((a) => a.ssid && a.ssid === i.wifi?.ssid && authStrength(a.authentication).rank < Math.min(s.rank, 2));
    if (weaker.length) out.push({ id: 'ssid-weaker-twin', severity: 'critical', title: 'Another access point uses your network name with weaker security', evidence: `${weaker.map((w) => `${w.bssid} (${w.authentication})`).join(', ')}`, advice: 'If this is not your own repeater or guest network, it may be imitating yours. Do not connect to it.' });
  }
  if (i.network?.firewall.length) {
    const off = i.network.firewall.filter((f) => !f.enabled);
    out.push(off.length
      ? { id: 'pc-firewall', severity: 'warning', title: 'This computer\'s firewall is off', evidence: `Off for: ${off.map((f) => f.name).join(', ')}.`, advice: 'Turn it on in your system\'s security settings, unless another firewall manages it.' }
      : { id: 'pc-firewall', severity: 'good', title: 'This computer\'s firewall is on', evidence: 'It is enabled for every type of network.' });
  }
  if (i.dns) {
    if (i.dns.hijacksMissing) out.push({ id: 'dns-hijack', severity: 'warning', title: 'DNS invents answers for names that do not exist', evidence: 'A random, unregistered name resolved to an address.', advice: 'Your provider or router rewrites DNS. Consider a resolver that does not.' });
    const failed = i.dns.servers.filter((s) => s.error);
    if (failed.length) out.push({ id: 'dns-failed', severity: 'warning', title: 'A configured DNS server did not answer', evidence: failed.map((f) => `${f.server}: ${f.error}`).join('; '), advice: 'Remove or replace the unreachable server.' });
    if (i.dns.blocksAds === false) out.push({ id: 'dns-filter', severity: 'info', title: 'DNS does not block ads or trackers', evidence: `${i.dns.blockedHosts.length} of ${i.dns.testedHosts.length} known ad and tracker hosts were blocked.`, advice: 'A filtering resolver or a local AdGuard Home can add this without new router firmware.' });
    if (i.dns.blocksAds) out.push({ id: 'dns-filter', severity: 'good', title: 'DNS blocks known ad and tracker hosts', evidence: `${i.dns.blockedHosts.length} of ${i.dns.testedHosts.length} test hosts were blocked.` });
  }
  if (i.upnpGateways?.length) out.push({ id: 'upnp-igd', severity: 'warning', title: 'A router advertises UPnP port mapping', evidence: `Internet Gateway Device announced by ${i.upnpGateways.join(', ')}.`, advice: 'Any device on the network can open ports through it. Turn UPnP off in the router if no game or app needs it.' });
  const order = { critical: 0, warning: 1, info: 2, good: 3 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}
