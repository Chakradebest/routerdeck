import { RouterError } from './openwrt.ts';
import { checkKey, checkName, SAFE_SECURITY, Silent, Unsupported, type Change, type Plan, type Protocol, type Radio, type Snap } from './linksys.ts';
import { isPrivateIPv4 } from './safety.ts';

/** Older Cisco and Linksys routers, such as the E2500, are controlled through HNAP 1. Formats: Cisco's published HNAP Device Kit. */
const SPACE = 'http://purenetworks.com/HNAP1/';
const NAMES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
export const escapeXml = (s: string) => s.replace(/[&<>"']/g, (c) => NAMES[c]!);
const unescapeXml = (s: string) => s.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (_, d: string, h: string, n: string) => (n ? Object.keys(NAMES).find((k) => NAMES[k] === `&${n.toLowerCase()};`)! : String.fromCodePoint(Math.min(0x10ffff, d ? Number(d) : Number.parseInt(h, 16)))));
/** The raw content of every element with this name. */
export const blocks = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, 'g'))].map((m) => m[1] ?? '');
export const value = (xml: string, name: string) => unescapeXml((blocks(xml, name)[0] ?? '').trim());
const fields = (v: Record<string, string>) => Object.entries(v).map(([k, x]) => `<${k}>${escapeXml(x)}</${k}>`).join('');

export async function hnap(ip: string, action: string, body = '', password?: string, timeoutMs = 10_000): Promise<string> {
  const headers: Record<string, string> = { 'content-type': 'text/xml; charset=utf-8', soapaction: `"${SPACE}${action}"` };
  if (password !== undefined) headers.authorization = `Basic ${Buffer.from(`admin:${password}`).toString('base64')}`;
  let text: string, status: number;
  try {
    const res = await fetch(`http://${ip}/HNAP1/`, { method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(timeoutMs), body: `<?xml version="1.0" encoding="utf-8"?>\n<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${action} xmlns="${SPACE}">${body}</${action}></soap:Body></soap:Envelope>` });
    status = res.status; text = (await res.text()).slice(0, 200_000);
  } catch { throw new Silent('The router did not answer. Check the cable or its Wi-Fi.'); }
  if (status === 401) throw new RouterError('The router did not accept this password.');
  const result = value(text, `${action}Result`);
  if (result === 'OK' || result === 'REBOOT') return text;
  if (status !== 200 || result === '') throw new Unsupported('This router\'s firmware does not have this function.');
  throw new RouterError(`The router refused the change (${/^\w{1,60}$/.test(result) ? result : 'unknown reason'}).`);
}

const RADIO = ['Enabled', 'Mode', 'SSID', 'SSIDBroadcast', 'ChannelWidth', 'Channel', 'SecondaryChannel', 'QoS'], SECURITY = ['Enabled', 'Type', 'Encryption', 'Key', 'KeyRenewal', 'RadiusIP1', 'RadiusPort1', 'RadiusSecret1', 'RadiusIP2', 'RadiusPort2', 'RadiusSecret2'];
interface Raw { radio: Record<string, string>; security: Record<string, string>; ciphers: Record<string, string[]> }
type HnapRadio = Radio & { raw: Raw };
const pick = (xml: string, names: string[]) => Object.fromEntries(names.map((n) => [n, value(xml, n)]));

async function read(ip: string, password: string): Promise<Snap> {
  const optional = (action: string) => hnap(ip, action, '', password).catch((e: Error) => { if (e instanceof Unsupported) return ''; throw e; });
  // One after another: the small processors in these routers answer badly to many questions at once.
  const info = await hnap(ip, 'GetDeviceSettings', '', password), list = await hnap(ip, 'GetWLanRadios', '', password), radios: HnapRadio[] = [];
  for (const x of blocks(list, 'RadioInfo')) {
    const id = value(x, 'RadioID'), ask = fields({ RadioID: id });
    const radio = pick(await hnap(ip, 'GetWLanRadioSettings', ask, password), RADIO), security = pick(await hnap(ip, 'GetWLanRadioSecurity', ask, password), SECURITY);
    const kinds = blocks(x, 'SecurityInfo').map((s) => [value(s, 'SecurityType'), blocks(blocks(s, 'Encryptions')[0] ?? '', 'string').map((v) => v.trim())] as const), secured = security.Enabled === 'true';
    // Wide channels are listed separately. Only the plain ones belong here.
    const channels = blocks(blocks(x.replace(/<(?:\w+:)?WideChannels[\s\S]*<\/(?:\w+:)?WideChannels>/, ''), 'Channels')[0] ?? '', 'int').map(Number).filter(Number.isInteger);
    radios.push({ radioID: id, band: value(x, 'Frequency') === '5' ? '5GHz' : '2.4GHz', supportedSecurityTypes: kinds.map(([t]) => t), supportedChannelsForChannelWidths: [{ channelWidth: 'Auto', channels }], raw: { radio, security, ciphers: Object.fromEntries(kinds) },
      settings: { isEnabled: radio.Enabled === 'true', ssid: radio.SSID!, channel: Number(radio.Channel) || 0, channelWidth: radio.ChannelWidth!, security: secured ? security.Type! : 'None', ...(secured && /PSK$/.test(security.Type!) && { wpaPersonalSettings: { passphrase: security.Key! } }) } });
  }
  const lan = await optional('GetRouterLanSettings2'), clients = await optional('GetConnectedDevices');
  return { model: value(info, 'ModelName'), hardware: '', firmware: value(info, 'FirmwareVersion'), services: [], radios, lan: lan ? { ipAddress: value(lan, 'RouterIPAddress'), isDHCPEnabled: value(lan, 'DHCPServerEnabled') === 'true', leaseTime: value(lan, 'LeaseTime') } : undefined,
    devices: blocks(clients, 'ConnectedClient').filter((c) => value(c, 'Active') !== 'false').map((c) => ({ name: value(c, 'DeviceName'), ip: '', mac: value(c, 'MacAddress').toLowerCase() })), deviceName: value(info, 'DeviceName') };
}

export function plan(s: Snap, c: Change): Plan {
  if (c.kind === 'restart') return { title: 'Restart', steps: [{ action: 'Reboot', body: '' }], check: () => true };
  if (c.kind === 'extend') {
    const ip = c.ip;
    if (!s.lan) throw new RouterError('This router\'s firmware does not let the app change its address.');
    if (!isPrivateIPv4(ip) || /\.(0|1|255)$/.test(ip)) throw new RouterError('Enter a free address of your home network, such as 192.168.1.250. Addresses ending in 1 usually belong to the main router.');
    // An empty value would clear the field, so everything is sent. The first and last address do not matter without DHCP.
    return { title: 'Extender by cable', steps: [{ action: 'SetRouterLanSettings2', body: `${fields({ RouterIPAddress: ip, RouterSubnetMask: '255.255.255.0', DHCPServerEnabled: 'false', IPAddressFirst: ip, IPAddressLast: ip, LeaseTime: String(s.lan.leaseTime || '1440') })}<DHCPReservations />` }], check: () => true };
  }
  if (c.kind !== 'wifi') throw new RouterError('The app cannot change this on this router.');
  const r = s.radios.find((x) => x.radioID === c.radio) as HnapRadio | undefined;
  if (!r) throw new RouterError('Unknown radio.');
  const old = r.raw, radio: Record<string, string> = { ...old.radio, Enabled: String(c.on) }, security: Record<string, string> = { ...old.security };
  if (c.on) {
    checkName(c.ssid);
    if (c.channel !== r.settings.channel && c.channel !== 0 && !r.supportedChannelsForChannelWidths![0]!.channels.includes(c.channel)) throw new RouterError('This router does not offer that channel.');
    radio.SSID = c.ssid;
    // A wide channel needs a matching pair, so a channel that is chosen by hand is always a normal one.
    if (c.channel !== r.settings.channel) Object.assign(radio, { Channel: String(c.channel), SecondaryChannel: '0', ...(c.channel !== 0 && { ChannelWidth: '20' }) });
    if (c.security !== r.settings.security && !(c.security in SAFE_SECURITY && old.ciphers[c.security])) throw new RouterError('This router does not offer that type of security.');
    if (c.security in SAFE_SECURITY) {
      const key = c.password || r.settings.wpaPersonalSettings?.passphrase || '';
      if (c.password || !key) checkKey(key);
      const ciphers = old.ciphers[c.security] ?? [];
      security.Key = key;
      if (c.security !== r.settings.security) Object.assign(security, { Enabled: 'true', Type: c.security, Encryption: ciphers.includes('AES') ? 'AES' : ciphers[0] ?? 'AES', KeyRenewal: '3600' });
    } else if (c.password) throw new RouterError('Choose WPA2 to set a password.');
  }
  const differs = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).some((k) => a[k] !== b[k]), id = { RadioID: r.radioID };
  const steps = (toRadio: Record<string, string>, toSecurity: Record<string, string>) => [
    // Security first, so that a network is never on air without its password.
    ...(differs(security, old.security) ? [{ action: 'SetWLanRadioSecurity', body: fields({ ...id, ...toSecurity }) }] : []),
    ...(differs(radio, old.radio) ? [{ action: 'SetWLanRadioSettings', body: fields({ ...id, ...toRadio }) }] : [])];
  const shows = (wantRadio: Record<string, string>, wantSecurity: Record<string, string>) => (x: Snap) => {
    const g = (x.radios.find((y) => y.radioID === r.radioID) as HnapRadio | undefined)?.raw;
    if (!g || g.radio.Enabled !== wantRadio.Enabled) return false;
    if (wantRadio.Enabled !== 'true') return true;
    return g.radio.SSID === wantRadio.SSID && (wantRadio.Channel === '0' || g.radio.Channel === wantRadio.Channel) && g.security.Enabled === wantSecurity.Enabled && (wantSecurity.Enabled !== 'true' || (g.security.Type === wantSecurity.Type && g.security.Key === wantSecurity.Key));
  };
  const todo = steps(radio, security), title = `Wi-Fi ${r.band}`;
  if (!todo.length) throw new RouterError('Nothing was changed yet.');
  return { title, steps: todo, check: shows(radio, security), undo: { title, steps: steps(old.radio, old.security), check: shows(old.radio, old.security) } };
}

export const hnapProtocol: Protocol = {
  can: { guest: false, extend: true },
  model: async (ip) => value(await fetch(`http://${ip}/HNAP1/`, { redirect: 'error', signal: AbortSignal.timeout(8000) }).then((r) => r.text(), () => { throw new Silent('The router did not answer. Check the cable or its Wi-Fi.'); }), 'ModelName'),
  read, plan,
  send: async (ip, action, body, password) => { await hnap(ip, action, body as string, password, 40_000); },
  ready: async (ip, password) => { await hnap(ip, 'IsDeviceReady', '', password, 5000); },
  setPassword: async (ip, password, next, s) => { await hnap(ip, 'SetDeviceSettings', fields({ DeviceName: s.deviceName || s.model, AdminPassword: next }), password, 40_000); },
};
