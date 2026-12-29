import { isIPv4 } from 'node:net';

export class SafetyError extends Error {}

/** Private and link-local ranges. None of them can be reached across the internet. */
export function isPrivateIPv4(ip: string): boolean {
  if (!isIPv4(ip)) return false;
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}

export const normaliseMac = (mac: string) => mac.toLowerCase().replaceAll('-', ':');

/** Routers number their ports and radios next to each other, sometimes with the "locally administered" bit set. */
export function sameRouter(x: string, y: string): boolean {
  const p = (m: string) => normaliseMac(m).split(':').map((v) => Number.parseInt(v, 16));
  const a = p(x), b = p(y);
  return a.length === 6 && b.length === 6 && (a[0]! & 0xfd) === (b[0]! & 0xfd) && [1, 2, 3, 4].every((i) => a[i] === b[i]) && Math.abs(a[5]! - b[5]!) <= 15;
}

export interface GuardContext {
  neighbours: { ip: string; mac: string }[]; gateways: string[]; protectedMacs: string[];
  /** The owner confirmed that this is a spare router. */
  spare: boolean;
  /** Hardware address recorded when this device was first paired. */
  pairedMac?: string;
}

/**
 * Decides whether RouterDeck may open a connection to a device's management interface, and returns its hardware address.
 * Fails closed: anything unknown or ambiguous is refused.
 */
export function assertInspectable(ip: string, c: GuardContext): string {
  if (!isPrivateIPv4(ip)) throw new SafetyError(`${ip || 'Empty address'} is not a private LAN address.`);
  if (c.protectedMacs.length === 0) throw new SafetyError('Connect this PC to your main network once first, so RouterDeck knows which router to leave alone.');
  const macs = [...new Set(c.neighbours.filter((n) => n.ip === ip).map((n) => normaliseMac(n.mac)))];
  if (macs.length === 0) throw new SafetyError(`${ip} did not answer on this network, so its identity cannot be checked. Nothing was sent to its management interface.`);
  if (macs.length > 1) throw new SafetyError(`Two different devices use ${ip}. Unplug one of them first.`);
  const mac = macs[0]!;
  if (c.protectedMacs.some((p) => sameRouter(p, mac))) throw new SafetyError(`${ip} belongs to a protected router. RouterDeck never contacts its management interface.`);
  if (c.gateways.includes(ip) && !c.spare) throw new SafetyError(`${ip} is a gateway for this PC. Tick "This is a spare router" if you are sure it is not your main one.`);
  if (c.pairedMac && c.pairedMac !== mac) throw new SafetyError(`A different device is using ${ip} than the one paired before. Check which router is plugged in, or forget the pairing.`);
  return mac;
}

type Found = { ip: string; over: 'cable' | 'wifi'; address: string } | { reason: 'cable' | 'address' | 'router' };
/** Where a spare router is: on the cable, or else the one whose Wi-Fi this computer has joined. A protected router is never a candidate. */
export function whereIsSpare(port: { address: string; gateway: string; neighbours: { ip: string }[] } | undefined, wifi: { gateway: string; gatewayMac?: string; ipv4: string } | undefined, protectedMacs: string[]): Found {
  const ip = port && (port.gateway || port.neighbours.find((n) => isPrivateIPv4(n.ip))?.ip);
  if (ip) return { ip, over: 'cable', address: port.address };
  if (wifi?.gatewayMac && protectedMacs.length > 0 && !protectedMacs.some((p) => sameRouter(p, wifi.gatewayMac!))) return { ip: wifi.gateway, over: 'wifi', address: wifi.ipv4 };
  if (!port) return { reason: 'cable' };
  return { reason: port.address === '' || port.address.startsWith('169.254.') ? 'address' : 'router' };
}

/** Host names and IPv4 addresses only. A leading dash is refused so it can never be read as an option. */
export function assertHost(host: string): string {
  const h = host.trim();
  if (h.length === 0 || h.length > 253 || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(h)) throw new SafetyError('Enter a host name or IPv4 address.');
  return h;
}
