import { DatabaseSync } from 'node:sqlite';
import type { FleetDevice } from './types.ts';
import { randomBytes } from 'node:crypto';
import { MODELS } from './compat.ts';
import { modelInfo } from './catalog.ts';

export interface DeviceRow { mac: string; ip: string; name: string | null; label: string | null; first_seen: number; last_seen: number }
export interface Notice { id: number; ts: number; severity: string; title: string; detail: string; read: number }
export interface BackupRow { id: number; ts: number; fleet_id: string; revision: string; firmware: string; filename: string; size: number; sha256: string; note: string }

export class Store {
  readonly db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
      CREATE TABLE IF NOT EXISTS ping(ts INTEGER, target TEXT, ms REAL);
      CREATE INDEX IF NOT EXISTS ping_ts ON ping(target, ts);
      CREATE TABLE IF NOT EXISTS traffic(ts INTEGER PRIMARY KEY, rx_bps REAL, tx_bps REAL);
      CREATE TABLE IF NOT EXISTS device(mac TEXT PRIMARY KEY, ip TEXT, name TEXT, label TEXT, first_seen INTEGER, last_seen INTEGER);
      CREATE TABLE IF NOT EXISTS notice(id INTEGER PRIMARY KEY, ts INTEGER, severity TEXT, title TEXT, detail TEXT, read INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS fleet(id TEXT PRIMARY KEY, revision TEXT DEFAULT '', ip TEXT DEFAULT '', notes TEXT DEFAULT '', detected TEXT);
      CREATE TABLE IF NOT EXISTS backup(id INTEGER PRIMARY KEY, ts INTEGER, fleet_id TEXT, revision TEXT, firmware TEXT, filename TEXT, size INTEGER, sha256 TEXT, note TEXT, data BLOB);
      CREATE TABLE IF NOT EXISTS setting(key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE IF NOT EXISTS audit(ts INTEGER, action TEXT, detail TEXT);`);
    this.db.exec('CREATE TABLE IF NOT EXISTS change(id INTEGER PRIMARY KEY, ts INTEGER, fleet_id TEXT, title TEXT, diff TEXT, outcome TEXT)');
    const cols = (this.db.prepare('PRAGMA table_info(fleet)').all() as { name: string }[]).map((c) => c.name);
    for (const [c, type] of [['spare', 'INTEGER DEFAULT 0'], ['ready', 'INTEGER DEFAULT 0'], ['mac', 'TEXT'], ['fingerprint', 'TEXT']] as const) if (!cols.includes(c)) this.db.exec(`ALTER TABLE fleet ADD COLUMN ${c} ${type}`);
    if (!cols.includes('model')) {
      // Earlier versions had one fixed entry per model, with the model as its id.
      this.db.exec("ALTER TABLE fleet ADD COLUMN model TEXT; UPDATE fleet SET model = id; DELETE FROM fleet WHERE id = 'other' AND ip = ''");
    }
  }
  setting<T>(key: string, fallback: T): T {
    const r = this.db.prepare('SELECT value FROM setting WHERE key=?').get(key) as { value: string } | undefined;
    return r ? (JSON.parse(r.value) as T) : fallback;
  }
  setSetting(key: string, value: unknown) { this.db.prepare('INSERT OR REPLACE INTO setting VALUES(?,?)').run(key, JSON.stringify(value)); }
  audit(action: string, detail = '') { this.db.prepare('INSERT INTO audit VALUES(?,?,?)').run(Date.now(), action, detail); }
  audits() { return this.db.prepare('SELECT * FROM audit ORDER BY ts DESC LIMIT 50').all() as { ts: number; action: string; detail: string }[]; }

  addPing(target: string, ms: number | null) { this.db.prepare('INSERT INTO ping VALUES(?,?,?)').run(Date.now(), target, ms); }
  pings(target: string, since: number) { return this.db.prepare('SELECT ts, ms FROM ping WHERE target=? AND ts>=? ORDER BY ts').all(target, since) as { ts: number; ms: number | null }[]; }
  /** Chart data: one point per time bucket with the slowest reply and the number of lost ones. */
  pingChart(target: string, since: number, bucketMs: number) {
    return this.db.prepare('SELECT MIN(ts) ts, MAX(ms) ms, SUM(ms IS NULL) lost FROM ping WHERE target=? AND ts>=? GROUP BY CAST(ts/? AS INTEGER) ORDER BY 1').all(target, since, bucketMs) as { ts: number; ms: number | null; lost: number }[];
  }
  trafficChart(since: number, bucketMs: number) {
    return this.db.prepare('SELECT MIN(ts) ts, MAX(rx_bps) rx, MAX(tx_bps) tx FROM traffic WHERE ts>=? GROUP BY CAST(ts/? AS INTEGER) ORDER BY 1').all(since, bucketMs) as { ts: number; rx: number; tx: number }[];
  }
  addTraffic(rx: number, tx: number) { this.db.prepare('INSERT OR REPLACE INTO traffic VALUES(?,?,?)').run(Date.now(), rx, tx); }
  prune(days: number) {
    const cut = Date.now() - days * 86_400_000;
    for (const t of ['ping', 'traffic']) this.db.prepare(`DELETE FROM ${t} WHERE ts<?`).run(cut);
  }

  /** Records a sighting. Returns true when this hardware address has never been seen before. */
  seeDevice(mac: string, ip: string, online: boolean): boolean {
    const now = Date.now();
    const isNew = !this.db.prepare('SELECT 1 FROM device WHERE mac=?').get(mac);
    if (isNew) this.db.prepare('INSERT INTO device VALUES(?,?,NULL,NULL,?,?)').run(mac, ip, now, now);
    else if (online) this.db.prepare('UPDATE device SET ip=?, last_seen=? WHERE mac=?').run(ip, now, mac);
    return isNew;
  }
  devices() { return this.db.prepare('SELECT * FROM device ORDER BY last_seen DESC').all() as unknown as DeviceRow[]; }
  nameDevice(mac: string, name: string) { this.db.prepare('UPDATE device SET name=? WHERE mac=?').run(name, mac); }
  labelDevice(mac: string, label: string) { return this.db.prepare('UPDATE device SET label=? WHERE mac=?').run(label || null, mac).changes > 0; }

  /** What has really been done in this installation. The Help page shows progress from this. */
  milestones() {
    const has = (sql: string) => this.db.prepare(`SELECT EXISTS(${sql}) x`).get()!.x === 1;
    return {
      scan: this.setting('baseline', false), named: has('SELECT 1 FROM device WHERE label IS NOT NULL'), report: has("SELECT 1 FROM audit WHERE action='Exported a report'"),
      recorded: has("SELECT 1 FROM fleet WHERE ip<>'' AND spare=1"), inspected: has('SELECT 1 FROM fleet WHERE detected IS NOT NULL'), backup: has('SELECT 1 FROM backup'),
      scanned: has("SELECT 1 FROM audit WHERE action='Checked devices for open services'"), flashed: has("SELECT 1 FROM audit WHERE action='Installed firmware'"),
      connected: has("SELECT 1 FROM audit WHERE action='Connected to a router'"), kept: has("SELECT 1 FROM change WHERE outcome='kept'"), undone: has("SELECT 1 FROM change WHERE outcome='undone'"),
    };
  }

  notify(severity: string, title: string, detail: string) { this.db.prepare('INSERT INTO notice(ts,severity,title,detail) VALUES(?,?,?,?)').run(Date.now(), severity, title, detail); }
  notices() { return this.db.prepare('SELECT * FROM notice ORDER BY ts DESC LIMIT 100').all() as unknown as Notice[]; }
  readNotices() { this.db.exec('UPDATE notice SET read=1'); }

  fleet(): FleetDevice[] {
    const rows = this.db.prepare('SELECT * FROM fleet').all() as { id: string; model: string; revision: string; ip: string; notes: string; detected: string | null; spare: number; ready: number; mac: string | null; fingerprint: string | null }[];
    const order = (m: string) => { const i = MODELS.findIndex((x) => x.id === m); return i < 0 ? 99 : i; };
    return rows.sort((x, y) => order(x.model) - order(y.model)).flatMap((r) => {
      const info = modelInfo(r.model);
      return info ? [{ id: r.id, model: r.model, name: info.name, revision: r.revision, ip: r.ip, notes: r.notes, spare: r.spare === 1, ready: r.ready === 1, mac: r.mac ?? undefined, fingerprint: r.fingerprint ?? undefined, detected: r.detected ? JSON.parse(r.detected) as FleetDevice['detected'] : undefined }] : [];
    });
  }
  addFleet(model: string): string { const id = `r${randomBytes(5).toString('hex')}`; this.db.prepare("INSERT INTO fleet(id,model,revision,ip,notes) VALUES(?,?,'','','')").run(id, model); return id; }
  removeFleet(id: string) { this.db.prepare('DELETE FROM fleet WHERE id=?').run(id); }
  updateFleet(id: string, v: { revision: string; ip: string; notes: string; spare: boolean; ready?: boolean }) { this.db.prepare('UPDATE fleet SET revision=?, ip=?, notes=?, spare=?, ready=? WHERE id=?').run(v.revision, v.ip, v.notes, v.spare ? 1 : 0, v.ready ? 1 : 0, id); }
  moveFleet(id: string, ip: string) { this.db.prepare('UPDATE fleet SET ip=? WHERE id=?').run(ip, id); }
  pair(id: string, mac?: string, fingerprint?: string) { this.db.prepare('UPDATE fleet SET mac=?, fingerprint=? WHERE id=?').run(mac ?? null, fingerprint ?? null, id); }
  recordChange(id: string, title: string, diff: unknown, outcome: string) { this.db.prepare('INSERT INTO change(ts,fleet_id,title,diff,outcome) VALUES(?,?,?,?,?)').run(Date.now(), id, title, JSON.stringify(diff), outcome); }
  finishChange(id: string, outcome: string) { this.db.prepare('UPDATE change SET outcome=? WHERE id=(SELECT MAX(id) FROM change WHERE fleet_id=?)').run(outcome, id); }
  changes() { return this.db.prepare('SELECT id, ts, fleet_id, title, outcome FROM change ORDER BY ts DESC LIMIT 50').all() as { id: number; ts: number; fleet_id: string; title: string; outcome: string }[]; }
  setDetected(id: string, d: FleetDevice['detected']) { this.db.prepare('UPDATE fleet SET detected=? WHERE id=?').run(d ? JSON.stringify(d) : null, id); }

  addBackup(b: Omit<BackupRow, 'id' | 'ts'>, data: Buffer) {
    this.db.prepare('INSERT INTO backup(ts,fleet_id,revision,firmware,filename,size,sha256,note,data) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(Date.now(), b.fleet_id, b.revision, b.firmware, b.filename, b.size, b.sha256, b.note, data);
  }
  backups() { return this.db.prepare('SELECT id,ts,fleet_id,revision,firmware,filename,size,sha256,note FROM backup ORDER BY ts DESC').all() as unknown as BackupRow[]; }
  backupData(id: number) { return this.db.prepare('SELECT filename, data FROM backup WHERE id=?').get(id) as { filename: string; data: Uint8Array } | undefined; }
  deleteBackup(id: number) { return this.db.prepare('DELETE FROM backup WHERE id=?').run(id).changes > 0; }
}
