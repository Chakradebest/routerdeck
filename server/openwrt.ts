import http from 'node:http';
import tls from 'node:tls';

/** UCI sections as returned by the router: section name -> options. Option values are strings or lists. */
export type Section = Record<string, string | string[] | boolean | number>;
export type Config = Record<string, Section>;
export type UciOp =
  | { op: 'set'; config: string; section: string; values: Record<string, string | string[]> }
  | { op: 'add'; config: string; type: string; name: string; values: Record<string, string | string[]> }
  | { op: 'delete'; config: string; section: string; options?: string[] };

export interface Snapshot {
  board: { model: string; boardName: string; release: string; hostname: string };
  system: { uptime: number; load: number; memTotal: number; memAvailable: number; rootTotal: number; rootFree: number };
  interfaces: { name: string; proto: string; up: boolean; device: string; addresses: string[]; uptime: number }[];
  leases: { hostname: string; ip: string; mac: string }[];
  protocols: string[];
  configs: Record<'network' | 'wireless' | 'dhcp' | 'firewall' | 'dropbear' | 'upnpd', Config | undefined>;
  emptyPassword: boolean;
}

export class RouterError extends Error {}
const STATUS: Record<number, string> = { 2: 'invalid request', 3: 'method not found', 4: 'not found', 5: 'no data', 6: 'permission denied', 7: 'timed out', 9: 'failed' };
const NO_SESSION = '00000000000000000000000000000000';

/** Opens a TLS connection and reveals the certificate before any data is sent. */
export function openTls(host: string, port: number, timeoutMs = 6000): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const s = tls.connect({ host, port, rejectUnauthorized: false, timeout: timeoutMs });
    const fail = (e: Error) => { s.destroy(); reject(e); };
    s.once('error', fail).once('timeout', () => fail(new RouterError('The router did not answer in time.')));
    s.once('secureConnect', () => { s.removeListener('error', fail); s.setTimeout(0); resolve(s); });
  });
}
export const fingerprintOf = (s: tls.TLSSocket) => s.getPeerCertificate().fingerprint256;

export class OpenWrtClient {
  readonly host: string;
  readonly fingerprint?: string;
  private session = NO_SESSION;
  private id = 0;
  private password = '';
  emptyPassword = false;
  /** With a fingerprint the connection uses HTTPS and only talks to that exact certificate. Without one it uses HTTP. */
  constructor(host: string, fingerprint?: string) { this.host = host; this.fingerprint = fingerprint; }

  at(host: string): OpenWrtClient {
    const c = new OpenWrtClient(host, this.fingerprint);
    c.session = this.session; c.password = this.password; c.emptyPassword = this.emptyPassword;
    return c;
  }
  /**
   * Signs in again as a separate session. Every change uses its own, because OpenWrt keeps the edits of an
   * undone change as drafts in the session that made them, where the next change would send them again.
   */
  async fork(): Promise<OpenWrtClient> {
    const c = new OpenWrtClient(this.host, this.fingerprint);
    await c.login(this.password);
    return c;
  }

  private async post(path: string, type: string, payload: string, timeoutMs: number, limit: number): Promise<{ status: number; body: Buffer }> {
    let socket: tls.TLSSocket | undefined;
    if (this.fingerprint) {
      socket = await openTls(this.host, 443, timeoutMs);
      if (fingerprintOf(socket) !== this.fingerprint) { socket.destroy(); throw new RouterError('The router\'s certificate changed. Nothing was sent. If you reinstalled or reset it, forget the pairing and connect again.'); }
    }
    const answer = new Promise<{ status: number; body: Buffer }>((resolve, reject) => {
      const req = http.request({
        host: this.host, port: 80, path, method: 'POST', timeout: timeoutMs, agent: false,
        ...(socket ? { createConnection: () => socket } : {}),
        headers: { host: this.host, 'content-type': type, 'content-length': Buffer.byteLength(payload), connection: 'close' },
      }, (res) => {
        const chunks: Buffer[] = []; let size = 0;
        res.on('data', (c: Buffer) => { size += c.length; if (size > limit) req.destroy(new RouterError('The router sent too much data.')); else chunks.push(c); });
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      });
      req.on('timeout', () => req.destroy(new RouterError('The router did not answer in time.'))).on('error', reject);
      req.end(payload);
    });
    // Node does not close a socket it was handed, so each call must do it.
    try { return await answer; } finally { socket?.destroy(); }
  }

  async call<T = Record<string, unknown>>(object: string, method: string, args: object = {}, timeoutMs = 10_000): Promise<T> {
    const { status, body } = await this.post('/ubus', 'application/json', JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method: 'call', params: [this.session, object, method, args] }), timeoutMs, 4 * 1024 * 1024);
    if (status !== 200) throw new RouterError(status === 404 ? 'This device has no OpenWrt management interface.' : `The router answered with status ${status}.`);
    let r: { result?: [number, T?]; error?: { code: number; message: string } };
    try { r = JSON.parse(body.toString('utf8')) as typeof r; } catch { throw new RouterError('This device did not answer like an OpenWrt router.'); }
    if (r.error) throw new RouterError(r.error.code === -32002 ? 'The router session ended or does not allow this. Connect again.' : `The router refused: ${r.error.message}`);
    const code = r.result?.[0] ?? 9;
    if (code !== 0) throw new RouterError(`${object} ${method}: ${STATUS[code] ?? `error ${code}`}.`);
    return (r.result?.[1] ?? {}) as T;
  }
  private maybe = <T>(object: string, method: string, args: object = {}) => this.call<T>(object, method, args).catch((e: unknown) => { if (e instanceof RouterError) return undefined; throw e; });

  async login(password: string) {
    try {
      const r = await this.call<{ ubus_rpc_session: string }>('session', 'login', { username: 'root', password, timeout: 3600 });
      if (!/^[0-9a-f]{32}$/.test(r.ubus_rpc_session)) throw new RouterError('The router returned an unreadable session.');
      this.session = r.ubus_rpc_session; this.password = password; this.emptyPassword = password === '';
    } catch (e) {
      if (e instanceof RouterError && /permission denied/.test(e.message)) throw new RouterError('Wrong password.');
      throw e;
    }
  }
  async logout() { await this.maybe('session', 'destroy'); this.session = NO_SESSION; this.password = ''; }

  board = async (): Promise<Snapshot['board']> => {
    const b = await this.call<{ model?: string; board_name?: string; hostname?: string; release?: { version?: string; description?: string } }>('system', 'board');
    return { model: b.model ?? 'Unknown', boardName: b.board_name ?? '', hostname: b.hostname ?? '', release: b.release?.description ?? b.release?.version ?? '' };
  };
  config = async (config: string) => (await this.maybe<{ values: Config }>('uci', 'get', { config }))?.values;

  async snapshot(): Promise<Snapshot> {
    type Info = { uptime: number; load: number[]; memory: { total: number; available?: number; free: number }; root?: { total: number; free: number } };
    type If = { interface: string; proto: string; up: boolean; l3_device?: string; device?: string; uptime?: number; 'ipv4-address'?: { address: string; mask: number }[] };
    const [board, info, ifs, protos, leases, network, wireless, dhcp, firewall, dropbear, upnpd] = await Promise.all([
      this.board(), this.call<Info>('system', 'info'), this.call<{ interface: If[] }>('network.interface', 'dump'),
      this.maybe<Record<string, unknown>>('network', 'get_proto_handlers'),
      this.maybe<{ dhcp_leases?: { hostname?: string; ipaddr: string; macaddr?: string }[] }>('luci-rpc', 'getDHCPLeases'),
      ...(['network', 'wireless', 'dhcp', 'firewall', 'dropbear', 'upnpd'] as const).map(this.config),
    ] as const) as [Snapshot['board'], Info, { interface: If[] }, Record<string, unknown> | undefined, { dhcp_leases?: { hostname?: string; ipaddr: string; macaddr?: string }[] } | undefined, ...(Config | undefined)[]];
    return {
      board, emptyPassword: this.emptyPassword, protocols: Object.keys(protos ?? {}),
      system: { uptime: info.uptime, load: (info.load[0] ?? 0) / 65536, memTotal: info.memory.total, memAvailable: info.memory.available ?? info.memory.free, rootTotal: (info.root?.total ?? 0) * 1024, rootFree: (info.root?.free ?? 0) * 1024 },
      interfaces: ifs.interface.map((i) => ({ name: i.interface, proto: i.proto, up: i.up, device: i.l3_device ?? i.device ?? '', uptime: i.uptime ?? 0, addresses: (i['ipv4-address'] ?? []).map((a) => `${a.address}/${a.mask}`) })),
      leases: (leases?.dhcp_leases ?? []).map((l) => ({ hostname: l.hostname ?? '', ip: l.ipaddr, mac: (l.macaddr ?? '').toLowerCase() })),
      configs: { network, wireless, dhcp, firewall, dropbear, upnpd },
    };
  }

  /** Downloads the router's own settings archive, the same file its web page offers. */
  async backup(): Promise<Buffer> {
    const { status, body } = await this.post('/cgi-bin/cgi-backup', 'application/x-www-form-urlencoded', `sessionid=${this.session}`, 20_000, 4 * 1024 * 1024);
    if (status !== 200 || body[0] !== 0x1f || body[1] !== 0x8b) throw new RouterError('The router did not return a settings backup.');
    return body;
  }

  async stage(ops: UciOp[]) {
    for (const o of ops) {
      if (o.op === 'set') await this.call('uci', 'set', { config: o.config, section: o.section, values: o.values });
      else if (o.op === 'add') await this.call('uci', 'add', { config: o.config, type: o.type, name: o.name, values: o.values });
      else await this.call('uci', 'delete', { config: o.config, section: o.section, ...(o.options ? { options: o.options } : {}) });
    }
  }
  /** The router itself undoes the change after `seconds` unless confirm() arrives, even if this PC loses contact. */
  applyWithRollback = (seconds: number) => this.call('uci', 'apply', { rollback: true, timeout: seconds });
  confirm = () => this.call('uci', 'confirm');
}
