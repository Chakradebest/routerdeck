import { run } from './exec.ts';
import { macNetwork, macTraffic, macWifi, type Platform } from './parse.ts';

const out = async (file: string, args: string[]) => { try { return (await run(file, args)).stdout; } catch { return ''; } };
let recent: { at: number; data: ReturnType<typeof macWifi> } | undefined;
/** The system report takes a few seconds, so both callers share one result. */
async function wifi() {
  if (!recent || Date.now() - recent.at > 20_000) recent = { at: Date.now(), data: macWifi((await run('/usr/sbin/system_profiler', ['SPAirPortDataType', '-json'], 60_000)).stdout) };
  return recent.data;
}
export const macos: Platform = {
  name: 'macos',
  async network() {
    const [routes, ifconfig, ports, dns, arp, firewall] = await Promise.all([out('/usr/sbin/netstat', ['-rn', '-f', 'inet']), out('/sbin/ifconfig', []), out('/usr/sbin/networksetup', ['-listallhardwareports']), out('/usr/sbin/scutil', ['--dns']), out('/usr/sbin/arp', ['-an']), out('/usr/libexec/ApplicationFirewall/socketfilterfw', ['--getglobalstate'])]);
    return macNetwork({ routes, ifconfig, ports, dns, arp, firewall });
  },
  wifi: async () => (await wifi()).own,
  accessPoints: async () => (await wifi()).aps,
  pingArgs: (host, ms) => ['-c', '1', '-W', String(ms), host],
  trace: (host) => [['/usr/sbin/traceroute', ['-n', '-m', '15', '-w', '1', '-q', '1', host]]],
  watchTraffic(onSample) {
    const t = setInterval(() => void out('/usr/sbin/netstat', ['-ibn']).then((x) => macTraffic(x).forEach((i) => onSample(i.name, i.rx, i.tx))), 5000);
    return () => clearInterval(t);
  },
};
