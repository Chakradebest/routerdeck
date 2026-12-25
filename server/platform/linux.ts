import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { run } from './exec.ts';
import { linuxNetwork, linuxWifi, type Platform } from './parse.ts';

const json = async <T>(args: string[]): Promise<T> => JSON.parse((await run('ip', ['-j', ...args])).stdout || '[]') as T;
const read = (p: string) => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
const FIELDS = ['-t', '-f', 'IN-USE,SSID,BSSID,CHAN,FREQ,SIGNAL,SECURITY,RATE', 'dev', 'wifi', 'list'];
const nmcli = async () => { try { return linuxWifi((await run('nmcli', FIELDS)).stdout); } catch { throw new Error('Wi-Fi details need NetworkManager (nmcli) on Linux.'); } };

export const linux: Platform = {
  name: 'linux',
  async network() {
    const [routes, addrs, neigh] = await Promise.all([json<never[]>(['route', 'show', 'default']), json<{ ifname: string }[]>(['-4', 'addr']), json<never[]>(['-4', 'neigh'])]);
    const links = existsSync('/sys/class/net') ? readdirSync('/sys/class/net') : [];
    const kinds = Object.fromEntries(links.map((n) => [n, existsSync(`/sys/class/net/${n}/wireless`) ? 'wifi' as const : existsSync(`/sys/class/net/${n}/device`) ? 'wired' as const : 'other' as const]));
    // Ports without an address are missing from the first list, but the connection guide needs them.
    const all = [...addrs, ...links.filter((n) => kinds[n] === 'wired' && !addrs.some((a) => a.ifname === n)).map((n) => ({ ifname: n, operstate: read(`/sys/class/net/${n}/operstate`).trim().toUpperCase() }))];
    return linuxNetwork(routes, all, neigh, read('/run/systemd/resolve/resolv.conf') || read('/etc/resolv.conf'), kinds);
  },
  async wifi() { const { own } = await nmcli(); return own && { name: 'Wi-Fi', state: 'connected', ssid: own.ssid, bssid: own.bssid, band: own.band, channel: own.channel, authentication: own.authentication, signalPct: own.signalPct, rxMbps: own.rate }; },
  async accessPoints() { return (await nmcli()).aps; },
  pingArgs: (host, ms) => ['-c', '1', '-W', String(Math.max(1, Math.ceil(ms / 1000))), host],
  trace: (host) => [['traceroute', ['-n', '-m', '15', '-w', '1', '-q', '1', host]], ['tracepath', ['-n', '-m', '15', host]]],
  watchTraffic(onSample) {
    const t = setInterval(() => { for (const line of read('/proc/net/dev').split('\n').slice(2)) { const c = line.trim().split(/[:\s]+/); if (c.length > 9) onSample(c[0]!, Number(c[1]), Number(c[9])); } }, 5000);
    return () => clearInterval(t);
  },
};
