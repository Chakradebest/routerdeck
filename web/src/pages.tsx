import { useEffect, useState } from 'react';
import { Download, Laptop, Router, Search, ShieldCheck, Smartphone } from 'lucide-react';
import { api, bits, clock, millis, when, type AppState, type History } from './api.ts';
import { LineChart, LoadBars } from './charts.tsx';
import { Action, Card, Stat, Status } from './ui.tsx';

export interface PageProps { s: AppState; reload: () => Promise<void>; go: (p: string) => void }
type Fleet = AppState['fleet'][number];
const deviceName = (d: AppState['devices'][number]) => d.label ?? d.name ?? (d.role === 'gateway' ? 'Main router' : 'Unnamed device');
const quality = { excellent: 'good', good: 'good', unstable: 'warning', poor: 'critical', 'no data': 'info' } as const;

function useHistory(hours: number, tick: number) {
  const [h, setH] = useState<History>();
  useEffect(() => { let live = true; void api<History>(`/history?hours=${hours}`).then((v) => { if (live) setH(v); }).catch(() => undefined); return () => { live = false; }; }, [hours, Math.floor(tick / (hours > 24 ? 300_000 : 10_000))]);
  return h;
}
const latency = (name: string, pts?: History['internet']) => [{ name, color: 'var(--s1)', points: (pts ?? []).map((p) => ({ ts: p.ts, v: p.ms, lost: p.lost })) }];
const traffic = (h?: History) => [
  { name: 'Download', color: 'var(--s1)', points: (h?.traffic ?? []).map((p) => ({ ts: p.ts, v: p.rx })) },
  { name: 'Upload', color: 'var(--s2)', points: (h?.traffic ?? []).map((p) => ({ ts: p.ts, v: p.tx })) },
];
const Findings = ({ list }: { list: AppState['findings'] }) => <ul className="findings">{list.map((f) => <li key={f.id}><Status level={f.severity} /><div><b>{f.title}</b><p>{f.evidence}</p>{f.advice && <p className="advice">{f.advice}</p>}</div></li>)}</ul>;

export function Overview({ s, go }: PageProps) {
  const hijacked = s.onMain && s.internetVia !== undefined && s.network !== undefined && s.internetVia !== s.network.interfaceAlias;
  const h = useHistory(1, s.now);
  const net = s.stability.internet, issues = s.findings.filter((f) => f.severity === 'critical' || f.severity === 'warning');
  const last = h?.internet.at(-1);
  const headline = s.networkError ? 'Not connected to a network' : last?.ms === null ? 'The internet did not answer the last check' : net.verdict === 'poor' || net.verdict === 'unstable' ? 'Connected, but the connection is unsteady' : issues.length ? `Online, with ${issues.length} thing${issues.length > 1 ? 's' : ''} to review` : net.verdict === 'no data' ? 'Online, still measuring' : 'Online and steady';
  return <>
    {hijacked && <div className="banner bad" role="alert"><p>This PC now sends internet traffic to the router on {s.internetVia}. If that router has no internet, this PC is offline.</p><button onClick={() => go('connect')}>How to fix it</button></div>}
    <div className="hero"><div><h1>{headline}</h1><p>{s.networkError ?? `${s.network?.interfaceAlias ?? 'Network'}${s.wifi?.ssid ? `, ${s.wifi.ssid}` : ''}. Main router at ${s.network?.gateway ?? 'unknown'}, protected from changes.`}</p></div><Status level={quality[net.verdict]}>{net.verdict === 'no data' ? 'Measuring' : `${net.verdict[0]!.toUpperCase()}${net.verdict.slice(1)} connection`}</Status></div>
    <div className="stats">
      <Stat label="Internet delay" value={millis(net.avgMs)} note={net.verdict === 'no data' ? 'Measuring' : `${net.lossPct.toFixed(1)}% lost in the last hour`} />
      <Stat label="Wi-Fi signal" value={s.wifi?.signalPct === undefined ? '–' : `${s.wifi.signalPct}%`} note={s.wifi?.band ? `${s.wifi.band}, channel ${s.wifi.channel}` : s.wifiError ?? 'Not on Wi-Fi'} />
      <Stat label="This PC right now" value={s.rate ? bits(s.rate.rx) : '–'} note={s.rate ? `${bits(s.rate.tx)} up` : 'Measuring'} />
      <Stat label="Devices seen online" value={s.devices.filter((d) => d.online).length} note={`${s.devices.length} known`} />
    </div>
    <div className="grid">
      <Card title="Internet delay, last hour" sub="Red marks are lost replies." wide><LineChart label="Internet delay over the last hour" series={latency('Internet', h?.internet)} format={(n) => millis(n)} /></Card>
      <Card title="Security" action={<button onClick={() => go('security')}>See all</button>}>{issues.length ? <Findings list={issues.slice(0, 3)} /> : <p className="empty">No warnings from the checks run so far.</p>}</Card>
      <Card title="Project routers" sub="Hardware must be verified before any firmware decision." action={<button onClick={() => go('fleet')}>Open</button>}>
        <ul className="rows">{s.fleet.map((f) => <li key={f.id}><Router size={18} aria-hidden /><b>{f.name}</b><span>{f.revision || 'Revision needed'}</span></li>)}</ul>
      </Card>
    </div>
  </>;
}

export function MapPage({ s }: PageProps) {
  const ds = s.devices.filter((d) => d.role !== 'gateway').slice(0, 14);
  const gw = s.devices.find((d) => d.role === 'gateway');
  const nodes = [{ key: 'pc', label: 'This PC', sub: s.network?.ipv4 ?? '', online: true, pc: true }, ...ds.map((d) => ({ key: d.mac, label: deviceName(d), sub: d.ip, online: d.online, pc: false }))];
  return <Card title="Network map" sub="Drawn from what this PC can see. Whether another device uses cable or Wi-Fi is not visible without router access." wide>
    <div className="map">
      <div className="node big"><Router size={22} aria-hidden /><b>{gw ? deviceName(gw) : 'Main router'}</b><small>{s.network?.gateway}</small><Status level="good">Protected</Status></div>
      <div className="trunk" /><div className="leaves">{nodes.map((n) => <div key={n.key} className={n.online ? 'node' : 'node off'}>{n.pc ? <Laptop size={18} aria-hidden /> : <Smartphone size={18} aria-hidden />}<b>{n.label}</b><small>{n.sub}</small><small>{n.online ? 'Online' : 'Not seen recently'}</small></div>)}</div>
    </div>
  </Card>;
}

function DeviceRow({ d, reload }: { d: AppState['devices'][number]; reload: () => Promise<void> }) {
  const [label, setLabel] = useState(d.label ?? '');
  return <tr><td><input aria-label={`Name for ${d.ip}`} value={label} placeholder={deviceName(d)} maxLength={60} onChange={(e) => setLabel(e.target.value)} onBlur={() => { if (label !== (d.label ?? '')) void api(`/devices/${d.mac}`, 'PUT', { label }).then(reload); }} /></td>
    <td>{d.ip}</td><td className="mono">{d.mac}{d.randomised && <small title="Phones and laptops often use a random address for privacy">private address</small>}</td><td>{d.online ? 'Online' : `Seen ${when(d.lastSeen)}`}</td>
    <td>{d.protected ? <Status level="good">Protected</Status> : <Action run={async () => { await api(`/devices/${d.mac}/protect`, 'POST'); await reload(); }}>Protect</Action>}</td></tr>;
}
export function Devices({ s, reload }: PageProps) {
  return <Card title="Connected devices" sub="A scan sends one ping to each address on your own network. The first scan records what is already there, and later arrivals are announced." wide action={<Action kind="primary" run={async () => { await api('/scan/network', 'POST'); await reload(); }}><Search size={15} aria-hidden />Scan network</Action>}>
    <div className="scroll"><table><thead><tr><th>Name</th><th>IP address</th><th>Hardware address</th><th>Status</th><th>Inspection</th></tr></thead><tbody>{s.devices.map((d) => <DeviceRow key={d.mac} d={d} reload={reload} />)}</tbody></table></div>
    <p className="note">Per-device traffic, blocking and signal need a managed router, so they are not shown here. Protected devices are never contacted beyond ping.</p>
  </Card>;
}

export function Wifi({ s, reload }: PageProps) {
  return <>
    {s.wifiError && <div className="banner"><Status level="warning">{s.wifiError}</Status></div>}
    <div className="stats"><Stat label="Network" value={s.wifi?.ssid ?? '–'} note={s.wifi?.authentication} /><Stat label="Signal" value={s.wifi?.rssi === undefined ? '–' : `${s.wifi.rssi} dBm`} note={s.wifi?.signalPct === undefined ? '' : `${s.wifi.signalPct}%`} /><Stat label="Link speed" value={s.wifi?.rxMbps ? `${s.wifi.rxMbps.toFixed(0)} Mbps` : '–'} note={s.wifi?.radio} /><Stat label="Channel" value={s.wifi?.channel ?? '–'} note={s.wifi?.band} /></div>
    <div className="grid two">{s.bands.map((b) => <Card key={b.band} title={`${b.band} channel load`} sub={b.recommendation}>
      <LoadBars items={b.scores.map((c) => ({ label: String(c.channel), value: c.load, note: `${c.networks} network${c.networks === 1 ? '' : 's'}${c.dfs ? ', radar band' : ''}`, current: c.channel === b.current || (b.band === '5 GHz' && b.current !== undefined && b.current > c.channel && b.current - c.channel <= 12) }))} />
      {b.ownChannels.length > 0 && <p className="note">Your own access points here use channel {b.ownChannels.join(' and ')}. They are left out of the load.</p>}
      {b.interferers.length > 0 && <p className="note">Overlapping yours: {b.interferers.slice(0, 5).map((i) => `${i.ssid} (${i.signalPct}%)`).join(', ')}</p>}
    </Card>)}</div>
    <Card title="Nearby access points" sub={s.apsAt ? `Scanned at ${clock(s.apsAt)}` : undefined} wide action={<Action run={async () => { await api('/scan/wifi', 'POST'); await reload(); }}>Scan again</Action>}>
      <div className="scroll"><table><thead><tr><th>Network</th><th>Signal</th><th>Band</th><th>Channel</th><th>Security</th><th>Access point</th></tr></thead><tbody>{[...s.aps].sort((a, b) => b.signalPct - a.signalPct).map((a) => <tr key={a.bssid + a.channel}><td>{a.ssid || <i>Hidden</i>}</td><td>{a.signalPct}%</td><td>{a.band}</td><td>{a.channel}</td><td>{a.authentication}</td><td className="mono">{a.bssid}</td></tr>)}</tbody></table></div>
      <p className="note">Load is relative received signal from other networks at this PC's location. Windows does not report channel width, so 5 GHz networks are assumed to use 80 MHz. Non-Wi-Fi interference such as microwaves cannot be measured.</p>
    </Card>
  </>;
}

const RANGES = [[1, '1 hour'], [24, '24 hours'], [168, '7 days'], [720, '30 days']] as const;
const Range = ({ v, set }: { v: number; set: (n: number) => void }) => <div className="range" role="group" aria-label="Time range">{RANGES.map(([h, l]) => <button key={h} aria-pressed={v === h} onClick={() => set(h)}>{l}</button>)}</div>;

export function Internet({ s, reload }: PageProps) {
  const [hours, setHours] = useState(1);
  const h = useHistory(hours, s.now);
  return <>
    <Range v={hours} set={setHours} />
    <div className="grid two">{([['Internet', s.stability.internet, h?.internet], ['Router', s.stability.gateway, h?.gateway]] as const).map(([name, x, pts]) => <Card key={name} title={`${name} delay`} sub={`Last hour: average ${millis(x.avgMs)}, jitter ${millis(x.jitterMs)}, ${x.lossPct.toFixed(1)}% lost`} action={<Status level={quality[x.verdict]}>{x.verdict}</Status>}><LineChart label={`${name} delay`} series={latency(name, pts)} format={(n) => millis(n)} /></Card>)}</div>
    <Card title="DNS" sub={s.dns ? `Checked at ${clock(s.dns.checkedAt)}` : 'Not checked yet'} wide action={<Action run={async () => { await api('/check/dns', 'POST'); await reload(); }}>Check again</Action>}>
      <ul className="rows">{s.dns?.servers.map((d) => <li key={d.server}><b>{d.server}</b><span>{d.error ? `Failed: ${d.error}` : `${d.ms} ms`}</span></li>)}</ul>
      {s.dns && <p className="note">Ad and tracker hosts blocked: {s.dns.blockedHosts.length} of {s.dns.testedHosts.length}. Invents answers for missing names: {s.dns.hijacksMissing === undefined ? 'could not test' : s.dns.hijacksMissing ? 'yes' : 'no'}.</p>}
    </Card>
  </>;
}

export function Bandwidth({ s }: PageProps) {
  const [hours, setHours] = useState(1);
  const h = useHistory(hours, s.now);
  return <><Range v={hours} set={setHours} /><Card title="Traffic on this PC" sub={`${s.network?.interfaceAlias ?? 'No connection'}. Other devices' traffic never passes through this PC, so it cannot be counted here.`} wide><LineChart height={260} label="Download and upload on this PC" series={traffic(h)} format={bits} /></Card></>;
}

export function DoorScan({ s, reload }: { s: AppState; reload: () => Promise<void> }) {
  const { list, running, result: r } = s.doors, name = (mac: string, ip: string) => { const d = s.devices.find((x) => x.mac === mac); return d ? `${deviceName(d)} (${ip})` : ip; };
  const hits = (r?.devices ?? []).filter((d) => d.doors.length);
  return <Card title="Check my devices for open doors" sub={running ? `Checked ${running.done} of ${running.total} devices` : r ? `Last checked ${when(r.at)}: ${r.devices.length} devices` : 'Looks for risky services on your devices. Takes a few seconds.'} wide action={<Action kind="primary" run={async () => { const t = setInterval(() => void reload(), 1500); try { await api('/security/scan', 'POST'); } finally { clearInterval(t); await reload(); } }}>Start check</Action>}>
    {r && (hits.length ? <ul className="findings">{hits.flatMap((d) => d.doors.map((p) => list.find((x) => x.port === p)!).sort((a, b) => ['critical', 'warning', 'info'].indexOf(a.risk) - ['critical', 'warning', 'info'].indexOf(b.risk)).map((o) => <li key={d.mac + o.port}><Status level={o.risk} /><div><b>{o.name} on {name(d.mac, d.ip)}</b><p>{o.why}</p></div></li>))}</ul> : <p>None of the checked services is open.</p>)}
    <p className="note">Checks {list.length} well-known services by trying to connect. No passwords are tried. Protected routers are skipped. This is not a virus scan.</p></Card>;
}
export function Security({ s, go, reload }: PageProps) {
  return <><Card title="Security findings" sub="Each result states the evidence behind it." wide><Findings list={s.findings} />
    {!s.upnpScanned && <p className="note">UPnP has not been checked yet. <button className="link" onClick={() => go('devices')}>Run a network scan</button> to include it.</p>}
    <p className="note">Your main router's own firewall, firmware and admin settings are not checked, because RouterDeck never logs in to it.</p></Card><DoorScan s={s} reload={reload} /></>;
}

export function Diagnostics() {
  const [host, setHost] = useState('1.1.1.1');
  const [out, setOut] = useState('');
  const test = (kind: string) => async () => { setOut(''); setOut((await api<{ output: string }>('/diagnose', 'POST', { kind, host })).output); };
  return <Card title="Connection tests" sub="Run from this PC." wide>
    <label className="field">Host name or IPv4 address<input value={host} onChange={(e) => setHost(e.target.value)} spellCheck={false} /></label>
    <div className="buttons"><Action kind="primary" run={test('ping')}>Ping</Action><Action run={test('dns')}>DNS lookup</Action><Action run={test('trace')}>Trace route</Action></div>
    <pre aria-live="polite">{out || 'Results appear here. A trace can take up to a minute.'}</pre></Card>;
}

const VERDICT: Record<Fleet['verdict']['status'], ['good' | 'warning' | 'critical' | 'info', string]> = { supported: ['good', 'Supported'], experimental: ['warning', 'Experimental'], eol: ['warning', 'Limited, ended upstream'], 'vendor-only': ['critical', 'Stock firmware only'], unsupported: ['critical', 'Unsupported'], unknown: ['info', 'Verification needed'] };
function InspectResult({ f, go }: { f: Fleet; go: PageProps['go'] }) {
  const d = f.detected!, open = Object.entries(d.ports ?? {}).filter(([, o]) => o).map(([p]) => p.toUpperCase());
  const openwrt = /openwrt|luci/i.test(d.model ?? '');
  const level = d.mismatch || d.ports?.telnet ? 'warning' : d.model ? 'good' : 'info';
  const title = d.mismatch ? `This is a ${d.model}, not a ${f.name}` : openwrt ? 'Found: a router running OpenWrt' : d.model ? `Found: ${d.model}` : 'A device answered, but did not say what it is';
  return <div className={`result ${level}`} role="status">
    <Status level={level}>{title}</Status>
    {(d.firmware || d.revision) && <p>{d.firmware && <>Installed firmware: <b>{d.firmware}</b></>}{d.revision && <> Hardware revision reported: <b>{d.revision}</b></>}</p>}
    {d.ports && <p>{open.length ? `Management services that answer: ${open.join(', ')}.` : 'No management service answers.'}{d.ports.telnet && ' Telnet is unencrypted. Turn it off if you can.'}</p>}
    <p><b>Next:</b> {d.mismatch ? 'check which router is plugged in, or enter this address on the right card.' : openwrt ? 'open Router controls to manage it.' : d.model ? /R8000/.test(d.model) ? 'it runs its original firmware. To manage it from here, open Install firmware and put OpenWrt on it.' : 'it runs its original firmware, so RouterDeck can identify it but not change it. Controls become available once it runs OpenWrt.' : 'compare the label on the router with this card. Some devices only identify themselves after a login.'}</p>
    <div className="buttons">{openwrt && <button onClick={() => go('controls')}>Open Router controls</button>}<small>Inspected {when(d.at)}</small></div>
  </div>;
}
function FleetCard({ f, reload, go }: { f: Fleet; reload: () => Promise<void>; go: PageProps['go'] }) {
  const [v, setV] = useState({ revision: f.revision, ip: f.ip, notes: f.notes, spare: f.spare });
  const [step, setStep] = useState<string>();
  const [level, label] = VERDICT[f.verdict.status];
  const save = async () => { await api(`/fleet/${f.id}`, 'PUT', v); await reload(); };
  const inspect = async () => {
    await save();
    setStep(`Asking the device at ${v.ip || 'this address'} who it is. This takes about 5 seconds.`);
    try { await api(`/fleet/${f.id}/inspect`, 'POST'); await reload(); } finally { setStep(undefined); }
  };
  return <Card title={f.name} sub={f.labelHint} action={<Status level={level}>{label}</Status>}>
    <p>{f.verdict.summary}</p>
    <dl><dt>Firmware</dt><dd>{f.verdict.firmware}</dd><dt>Wi-Fi</dt><dd>{f.verdict.wifi}</dd><dt>Recovery</dt><dd>{f.verdict.recovery}</dd></dl>
    <div className="form"><label className="field">Revision on the label<select value={v.revision} disabled={f.revisions.length === 0} onChange={(e) => setV({ ...v, revision: e.target.value })}><option value="">Not verified</option>{f.revisions.map((r) => <option key={r}>{r}</option>)}</select></label>
      <label className="field">IP address<input value={v.ip} placeholder="192.168.x.x" onChange={(e) => setV({ ...v, ip: e.target.value })} /></label>
      <label className="field full">Notes<input value={v.notes} placeholder="Serial label, firmware version, power adapter" onChange={(e) => setV({ ...v, notes: e.target.value })} /></label></div>
    <label className="check"><input type="checkbox" checked={v.spare} onChange={(e) => setV({ ...v, spare: e.target.checked })} />This is a spare router, not my main one</label>
    <div className="buttons"><Action kind="primary" run={save} done="Saved">Save</Action><Action run={inspect}>Inspect without login</Action>{f.mac && <Action run={async () => { await api(`/fleet/${f.id}/forget`, 'POST'); await reload(); }} done="Forgotten">Forget pairing</Action>}</div>
    {step ? <div className="result busy" role="status"><b>Inspecting</b><p>{step}</p></div> : f.detected && <InspectResult f={f} go={go} />}
    {f.verdict.sources.length > 0 && <p className="note">Sources: {f.verdict.sources.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer">{i > 0 && ' '}{new URL(u).hostname}</a>)}</p>}
  </Card>;
}
export function FleetPage({ s, reload, go }: PageProps) {
  const [wrt, setWrt] = useState<string>();
  return <><div className="banner"><p>Record what each label says to get the right recommendation. Firmware can be installed on the R8000 only.</p><button onClick={() => go('install')}>Install firmware</button><Action run={async () => { const r = await api<{ stable: string; reviewed: string; newer: boolean }>('/check/openwrt', 'POST'); setWrt(r.newer ? `OpenWrt ${r.stable} is out. These recommendations were reviewed against ${r.reviewed}.` : `OpenWrt ${r.stable} is current and matches these recommendations.`); }}>Check OpenWrt release</Action>{wrt && <p>{wrt}</p>}</div>
    <div className="grid two">{s.fleet.map((f) => <FleetCard key={f.id} f={f} reload={reload} go={go} />)}</div></>;
}

export function Backups({ s, reload }: PageProps) {
  const [id, setId] = useState(s.fleet[0]!.id), [file, setFile] = useState<File>(), [firmware, setFirmware] = useState(''), [note, setNote] = useState(''), [ask, setAsk] = useState<number>();
  const dev = s.fleet.find((f) => f.id === id)!;
  return <>
    <Card title="Store a backup" sub="Export the settings file from the router's own page, then keep it here with its revision and checksum." wide>
      <div className="form"><label className="field">Router<select value={id} onChange={(e) => setId(e.target.value)}>{s.fleet.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label className="field">Firmware version<input value={firmware} onChange={(e) => setFirmware(e.target.value)} /></label><label className="field">Backup file<input type="file" onChange={(e) => setFile(e.target.files?.[0])} /></label><label className="field">Note<input value={note} onChange={(e) => setNote(e.target.value)} /></label></div>
      <div className="buttons"><Action kind="primary" done="Stored" run={async () => { if (!file) throw new Error('Choose a file first.'); await api(`/fleet/${id}/backup?${new URLSearchParams({ name: file.name, firmware, note })}`, 'POST', file); await reload(); }}>Store backup</Action></div>
      {!dev.revision && <p className="note">Record the revision of the {dev.name} on the Routers page first.</p>}
      <p className="note">Router backups usually contain Wi-Fi and admin passwords. They are stored unencrypted on this PC, readable by your Windows account.</p>
    </Card>
    <Card title="History" wide>{s.backups.length === 0 ? <p className="empty">No backups stored yet.</p> : <div className="scroll"><table><thead><tr><th>Stored</th><th>Router</th><th>Firmware</th><th>File</th><th>SHA-256</th><th /></tr></thead><tbody>{s.backups.map((b) => <tr key={b.id}><td>{when(b.ts)}</td><td>{s.fleet.find((f) => f.id === b.fleet_id)?.name} {b.revision}</td><td>{b.firmware || '–'}</td><td>{b.filename}{b.note && <small>{b.note}</small>}</td><td className="mono" title={b.sha256}>{b.sha256.slice(0, 12)}</td><td className="buttons"><a className="button" href={`/api/backups/${b.id}`} download>Download</a>{ask === b.id ? <><Action kind="danger" run={async () => { await api(`/backups/${b.id}`, 'DELETE'); await reload(); }}>Delete for good</Action><button onClick={() => setAsk(undefined)}>Keep</button></> : <button onClick={() => setAsk(b.id)}>Delete</button>}</td></tr>)}</tbody></table></div>}
      <p className="note">Restore a backup only from the router's own page, and only to the same model, revision and firmware family.</p></Card>
  </>;
}

export function Notices({ s, reload }: PageProps) {
  return <Card title="Notifications" wide action={<Action run={async () => { await api('/notices/read', 'POST'); await reload(); }}>Mark all read</Action>}>{s.notices.length === 0 ? <p className="empty">Nothing yet. New devices and outages appear here.</p> : <ul className="findings">{s.notices.map((n) => <li key={n.id} className={n.read ? 'read' : ''}><Status level={n.severity as 'info'} /><div><b>{n.title}</b><p>{n.detail}</p><p>{when(n.ts)}</p></div></li>)}</ul>}</Card>;
}

export function SettingsPage({ s, theme, setTheme }: PageProps & { theme: string; setTheme: (t: string) => void }) {
  const [ask, setAsk] = useState(false);
  return <div className="grid two">
    <Card title="Appearance"><div className="range" role="group" aria-label="Theme">{['dark', 'light'].map((t) => <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>{t === 'dark' ? 'Dark' : 'Light'}</button>)}</div></Card>
    <Card title="Reports" sub="A Markdown summary of everything measured."><div className="buttons"><a className="button" href="/api/report?redact=1" download><ShieldCheck size={15} aria-hidden />Shareable, names removed</a><a className="button" href="/api/report" download><Download size={15} aria-hidden />Full report</a></div></Card>
    <Card title="Protected routers" sub="RouterDeck refuses to open their management pages."><ul className="rows">{s.protectedMacs.map((m) => <li key={m}><ShieldCheck size={18} aria-hidden /><b className="mono">{m}</b><span>{m === s.network?.gatewayMac ? 'Current main router' : ''}</span></li>)}</ul></Card>
    <Card title="Background monitoring" sub={`Running since ${when(s.health.startedAt)}, using ${s.health.memoryMb} MB. Checks continue after you close this window, until you stop them here.`}>{ask ? <div className="buttons"><Action kind="danger" run={() => api('/shutdown', 'POST')} done="Stopped. You can close this window.">Stop RouterDeck</Action><button onClick={() => setAsk(false)}>Keep running</button></div> : <button onClick={() => setAsk(true)}>Stop monitoring</button>}</Card>
    <Card title="Activity log" wide><ul className="rows">{s.audit.slice(0, 15).map((a) => <li key={a.ts + a.action}><b>{a.action}</b><span>{a.detail} · {when(a.ts)}</span></li>)}</ul></Card>
  </div>;
}
