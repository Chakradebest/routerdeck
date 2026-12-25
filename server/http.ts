import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import type { Engine } from './engine.ts';
import type { Store } from './store.ts';
import { buildReport } from './report.ts';
import { assertHost, isPrivateIPv4, SafetyError } from './safety.ts';
import { isKnownRevision, modelById } from './compat.ts';
import { ChangeError } from './changes.ts';
import { RouterError } from './openwrt.ts';
import * as collect from './collect.ts';

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const MAX_BACKUP = 4 * 1024 * 1024;
class HttpError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

async function body(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new HttpError(413, 'That file is too large.');
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}
async function jsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  try {
    const v: unknown = JSON.parse((await body(req, 64 * 1024)).toString('utf8') || '{}');
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch (e) { if (e instanceof HttpError) throw e; }
  throw new HttpError(400, 'Invalid request.');
}
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const same = (a: string, b: string) => { const h = (s: string) => createHash('sha256').update(s).digest(); return timingSafeEqual(h(a), h(b)); };

export interface AppOptions { store: Store; engine: Engine; token: string; port: number; webRoot: string; onShutdown: () => void }

export function createApp({ store, engine, token, port, webRoot, onShutdown }: AppOptions) {
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

  async function api(req: IncomingMessage, res: ServerResponse, url: URL) {
    const route = `${req.method} ${url.pathname}`;
    const send = (v: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(v)); };
    const download = (name: string, type: string, data: string | Uint8Array) => {
      res.setHeader('content-type', type); res.setHeader('content-disposition', `attachment; filename="${name.replace(/[^\w.-]/g, '_')}"`); res.end(data);
    };
    if (route === 'GET /api/state') return send(engine.state());
    if (route === 'GET /api/history') {
      const hours = Math.min(720, Math.max(1, Number(url.searchParams.get('hours')) || 1));
      const since = Date.now() - hours * 3_600_000, bucket = Math.max(1000, Math.ceil((hours * 3_600_000) / 600));
      return send({ internet: store.pingChart('internet', since, bucket), gateway: store.pingChart('gateway', since, bucket), traffic: store.trafficChart(since, bucket) });
    }
    if (route === 'GET /api/report') {
      store.audit('Exported a report');
      return download('network-report.md', 'text/markdown; charset=utf-8', buildReport(engine.state(), url.searchParams.get('redact') === '1'));
    }
    if (route === 'POST /api/scan/wifi') { await engine.refreshWifi(); return send({ ok: true }); }
    if (route === 'POST /api/scan/network') { await engine.scanNetwork(); return send({ ok: true }); }
    if (route === 'POST /api/check/dns') { await engine.refreshDns(); return send({ ok: true }); }
    if (route === 'POST /api/check/openwrt') return send(await engine.latestOpenWrt());
    if (route === 'POST /api/notices/read') { store.readNotices(); return send({ ok: true }); }
    if (route === 'POST /api/shutdown') { send({ ok: true }); setTimeout(onShutdown, 100); return; }
    if (route === 'POST /api/diagnose') {
      const b = await jsonBody(req), host = assertHost(text(b.host, 253));
      if (b.kind === 'ping') {
        const r: (number | null)[] = [];
        for (let i = 0; i < 4; i++) r.push(await collect.ping(host));
        return send({ output: r.map((v, i) => `${i + 1}  ${v === null ? 'no reply' : `${v} ms`}`).join('\n') });
      }
      if (b.kind === 'dns') return send({ output: await collect.lookup(host) });
      if (b.kind === 'trace') return send({ output: await collect.traceroute(host) });
      throw new HttpError(400, 'Unknown test.');
    }
    if (route === 'POST /api/security/scan') { await engine.checkDoors(); return send({ ok: true }); }
    if (route === 'POST /api/firmware/prepare') { await engine.firmware.prepare(); return send({ ok: true }); }
    if (route === 'POST /api/firmware/flash') { const b = await jsonBody(req); if (b.kind !== 'openwrt' && b.kind !== 'stock') throw new HttpError(400, 'Unknown firmware.'); await engine.flash(b.kind, text(b.confirm, 40)); return send({ ok: true }); }
    if (route === 'POST /api/firmware/finish') { engine.finishFlash(); return send({ ok: true }); }
    if (route === 'POST /api/change/apply') { await engine.managed.apply(text((await jsonBody(req)).planId, 40)); return send({ ok: true }); }
    if (route === 'POST /api/change/keep') { await engine.managed.keep(); return send({ ok: true }); }
    if (route === 'POST /api/change/undo') { engine.managed.undo(); return send({ ok: true }); }
    let m = /^\/api\/devices\/([0-9a-f:]{17})$/.exec(url.pathname);
    if (m && req.method === 'PUT') {
      if (!store.labelDevice(m[1]!, text((await jsonBody(req)).label, 60))) throw new HttpError(404, 'Unknown device.');
      return send({ ok: true });
    }
    m = /^\/api\/devices\/([0-9a-f:]{17})\/protect$/.exec(url.pathname);
    if (m && req.method === 'POST') { engine.protect(m[1]!); return send({ ok: true }); }
    m = /^\/api\/fleet\/(\w+)(\/inspect|\/backup|\/connect|\/disconnect|\/forget|\/plan|\/password|\/survey|\/allowed|\/reload)?$/.exec(url.pathname);
    if (m && modelById(m[1]!)) {
      const id = m[1]!;
      if (req.method === 'PUT' && !m[2]) {
        const b = await jsonBody(req), v = { revision: text(b.revision, 20), ip: text(b.ip, 15), notes: text(b.notes, 1000), spare: b.spare === true };
        if (!isKnownRevision(id, v.revision)) throw new HttpError(400, 'Unknown revision for this model.');
        if (v.ip && !isPrivateIPv4(v.ip)) throw new HttpError(400, 'Enter a private LAN address, for example 192.168.1.2.');
        store.updateFleet(id, v); store.audit('Updated hardware record', id);
        return send({ ok: true });
      }
      if (req.method === 'POST' && m[2] === '/connect') {
        const b = await jsonBody(req);
        await engine.managed.connect(id, typeof b.password === 'string' ? b.password.slice(0, 200) : '', b.allowHttp === true);
        return send({ ok: true });
      }
      if (req.method === 'POST' && m[2] === '/disconnect') { await engine.managed.disconnect(id); return send({ ok: true }); }
      if (req.method === 'POST' && m[2] === '/forget') { await engine.managed.disconnect(id); store.pair(id); store.audit('Forgot a pairing', id); return send({ ok: true }); }
      if (req.method === 'POST' && m[2] === '/password') { const b = await jsonBody(req); await engine.managed.setPassword(id, typeof b.password === 'string' ? b.password : ''); return send({ ok: true }); }
      if (req.method === 'POST' && m[2] === '/survey') return send(await engine.managed.scanWifi(id, text((await jsonBody(req)).radio, 40)));
      if (req.method === 'POST' && m[2] === '/reload') { engine.managed.reloadFilters(id); return send({ ok: true }); }
      if (req.method === 'GET' && m[2] === '/allowed') return send(await engine.managed.allowed(id));
      if (req.method === 'PUT' && m[2] === '/allowed') { await engine.managed.setAllowed(id, text((await jsonBody(req)).sites, 5000)); return send({ ok: true }); }
      if (req.method === 'POST' && m[2] === '/plan') { const b = await jsonBody(req); return send(await engine.managed.plan(id, text(b.kind, 40), (b.params ?? {}) as Record<string, unknown>)); }
      if (req.method === 'POST' && m[2] === '/inspect') return send(await engine.inspectFleet(id));
      if (req.method === 'POST' && m[2] === '/backup') {
        const data = await body(req, MAX_BACKUP);
        if (data.length === 0) throw new HttpError(400, 'That file is empty.');
        const d = store.fleet().find((x) => x.id === id)!;
        if (!d.revision) throw new HttpError(400, 'Record the hardware revision first, so this backup cannot be mixed up with another version.');
        store.addBackup({ fleet_id: id, revision: d.revision, firmware: text(url.searchParams.get('firmware'), 60), note: text(url.searchParams.get('note'), 200), filename: text(url.searchParams.get('name'), 120) || 'backup.cfg', size: data.length, sha256: createHash('sha256').update(data).digest('hex') }, data);
        store.audit('Stored a configuration backup', id);
        return send({ ok: true });
      }
    }
    m = /^\/api\/backups\/(\d+)$/.exec(url.pathname);
    if (m && req.method === 'GET') {
      const b = store.backupData(Number(m[1]));
      if (!b) throw new HttpError(404, 'Backup not found.');
      return download(b.filename, 'application/octet-stream', b.data);
    }
    if (m && req.method === 'DELETE') {
      if (!store.deleteBackup(Number(m[1]))) throw new HttpError(404, 'Backup not found.');
      store.audit('Deleted a configuration backup', m[1]);
      return send({ ok: true });
    }
    throw new HttpError(404, 'Not found.');
  }

  return createServer((req, res) => {
    void (async () => {
      res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('cache-control', 'no-store');
      res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
      try {
        // Rejecting unknown Host values blocks DNS rebinding from web pages.
        if (!hosts.has(req.headers.host ?? '')) throw new HttpError(403, 'Forbidden host.');
        const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
        if (url.pathname === '/login') {
          if (!same(url.searchParams.get('t') ?? '', token)) throw new HttpError(401, 'Open RouterDeck from its Start menu shortcut.');
          res.writeHead(302, { location: '/', 'set-cookie': `rd=${token}; HttpOnly; SameSite=Strict; Path=/` }).end();
          return;
        }
        const cookie = /(?:^|;\s*)rd=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
        if (!same(cookie, token)) throw new HttpError(401, 'Open RouterDeck from its Start menu shortcut.');
        if (url.pathname.startsWith('/api/')) {
          if (req.method !== 'GET' && req.headers['x-routerdeck'] !== '1') throw new HttpError(403, 'Missing request header.');
          await api(req, res, url);
          return;
        }
        const rel = normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
        const file = join(webRoot, rel);
        if (!file.startsWith(webRoot + sep)) throw new HttpError(404, 'Not found.');
        const data = await readFile(file).catch(() => { throw new HttpError(404, 'Not found.'); });
        res.setHeader('content-type', MIME[extname(file)] ?? 'application/octet-stream');
        res.end(data);
      } catch (e) {
        const status = e instanceof HttpError ? e.status : e instanceof SafetyError || e instanceof ChangeError || e instanceof RouterError ? 400 : 500;
        if (status === 500) console.error(e);
        if (!res.headersSent) { res.statusCode = status; res.setHeader('content-type', 'application/json'); }
        res.end(JSON.stringify({ error: (e as Error).message }));
      }
    })();
  });
}
