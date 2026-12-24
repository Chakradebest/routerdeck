import { isIPv4 } from 'node:net';

export class SafetyError extends Error {}

export function isPrivateIPv4(ip: string): boolean {
  if (!isIPv4(ip)) return false;
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export const normaliseMac = (mac: string) => mac.toLowerCase().replaceAll('-', ':');

/**
 * Decides whether RouterDeck may open a connection to a device's management interface.
 * Fails closed: an address whose hardware identity is unknown is refused.
 */
export function assertInspectable(ip: string, ctx: { gateway?: string; macOf: (ip: string) => string | undefined; protectedMacs: string[] }): void {
  if (!isPrivateIPv4(ip)) throw new SafetyError(`${ip || 'Empty address'} is not a private LAN address.`);
  if (ip === ctx.gateway) throw new SafetyError(`${ip} is your current internet gateway. RouterDeck never contacts its management interface.`);
  const mac = ctx.macOf(ip);
  if (!mac) throw new SafetyError(`${ip} did not answer on this network, so its identity cannot be checked. Nothing was sent to its management interface.`);
  if (ctx.protectedMacs.includes(normaliseMac(mac))) throw new SafetyError(`${ip} belongs to a protected router.`);
}

/** Host names and IPv4 addresses only. A leading dash is refused so it can never be read as an option. */
export function assertHost(host: string): string {
  const h = host.trim();
  if (h.length === 0 || h.length > 253 || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(h)) throw new SafetyError('Enter a host name or IPv4 address.');
  return h;
}
