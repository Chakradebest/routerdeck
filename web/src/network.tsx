import { useEffect, useState } from 'react';
import { Laptop, Router, Search, Smartphone } from 'lucide-react';
import { api, bits, clock, millis, when, type AppState, type History } from './api.ts';
import { LineChart, LoadBars } from './charts.tsx';
import { Action, Card, Segments, Stat, Status, type PageProps } from './ui.tsx';

export const deviceName = (d: AppState['devices'][number]) => d.label ?? d.name ?? (d.role === 'gateway' ? 'Main router' : 'Unnamed device');
export const quality = { excellent: 'good', good: 'good', unstable: 'warning', poor: 'critical', 'no data': 'info' } as const;

export function useHistory(hours: number, tick: number) {
  const [h, setH] = useState<History>();
  useEffect(() => { let live = true; void api<History>(`/history?hours=${hours}`).then((v) => { if (live) setH(v); }).catch(() => undefined); return () => { live = false; }; }, [hours, Math.floor(tick / (hours > 24 ? 300_000 : 10_000))]);
  return h;
}
export const latency = (name: string, pts?: History['internet']) => [{ name, color: 'var(--s1)', points: (pts ?? []).map((p) => ({ ts: p.ts, v: p.ms, lost: p.lost })) }];
const traffic = (h?: History) => [
  { name: 'Download', color: 'var(--s1)', points: (h?.traffic ?? []).map((p) => ({ ts: p.ts, v: p.rx })) },
  { name: 'Upload', color: 'var(--s2)', points: (h?.traffic ?? []).map((p) => ({ ts: p.ts, v: p.tx })) },
];
const Findings = ({ list }: { list: AppState['findings'] }) => <ul className="findings">{list.map((f) => <li key={f.id}><Status level={f.severity} /><div><b>{f.title}</b><p>{f.evidence}</p>{f.advice && <p className="advice">{f.advice}</p>}</div></li>)}</ul>;

function MapCard({ s }: PageProps) {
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

function DeviceRow({ d, reload, pro }: { d: AppState['devices'][number]; reload: () => Promise<void>; pro: boolean }) {
  const [label, setLabel] = useState(d.label ?? '');
  return <tr><td><input aria-label={`Name for ${d.ip}`} value={label} placeholder={deviceName(d)} maxLength={60} onChange={(e) => setLabel(e.target.value)} onBlur={() => { if (label !== (d.label ?? '')) void api(`/devices/${d.mac}`, 'PUT', { label }).then(reload); }} /></td>
    <td>{d.ip}</td>{pro && <td className="mono">{d.mac}{d.randomised && <small title="Phones and laptops often use a random address for privacy">private address</small>}</td>}<td>{d.online ? 'Online' : `Seen ${when(d.lastSeen)}`}</td>
    {pro && <td>{d.protected ? <Status level="good">Protected</Status> : <Action run={async () => { await api(`/devices/${d.mac}/protect`, 'POST'); await reload(); }}>Protect</Action>}</td>}</tr>;
}
function Devices({ s, reload, pro }: PageProps) {
  return <Card title="Connected devices" sub="A scan sends one ping to each address on your own network. The first scan records what is already there, and later arrivals are announced." wide action={<Action kind="primary" run={async () => { await api('/scan/network', 'POST'); await reload(); }}><Search size={15} aria-hidden />Scan network</Action>}>
    <div className="scroll"><table><thead><tr><th>Name</th><th>IP address</th>{pro && <th>Hardware address</th>}<th>Status</th>{pro && <th>Inspection</th>}</tr></thead><tbody>{s.devices.map((d) => <DeviceRow key={d.mac} d={d} reload={reload} pro={pro} />)}</tbody></table></div>
    <p className="note">Per-device traffic, blocking and signal need a managed router, so they are not shown here. Protected devices are never contacted beyond ping.</p>
  </Card>;
}

function Wifi({ s, reload, pro }: PageProps) {
  return <>
    {s.wifiError && <div className="banner"><Status level="warning">{s.wifiError}</Status></div>}
    <div className="stats"><Stat label="Network" value={s.wifi?.ssid ?? '–'} note={s.wifi?.authentication} /><Stat label="Signal" value={s.wifi?.rssi === undefined ? '–' : `${s.wifi.rssi} dBm`} note={s.wifi?.signalPct === undefined ? '' : `${s.wifi.signalPct}%`} /><Stat label="Link speed" value={s.wifi?.rxMbps ? `${s.wifi.rxMbps.toFixed(0)} Mbps` : '–'} note={s.wifi?.radio} /><Stat label="Channel" value={s.wifi?.channel ?? '–'} note={s.wifi?.band} /></div>
    <div className="grid two">{s.bands.map((b) => <Card key={b.band} title={`${b.band} channel load`} sub={b.recommendation}>
      <LoadBars items={b.scores.map((c) => ({ label: String(c.channel), value: c.load, note: `${c.networks} network${c.networks === 1 ? '' : 's'}${c.dfs ? ', radar band' : ''}`, current: c.channel === b.current || (b.band === '5 GHz' && b.current !== undefined && b.current > c.channel && b.current - c.channel <= 12) }))} />
      {b.ownChannels.length > 0 && <p className="note">Your own access points here use channel {b.ownChannels.join(' and ')}. They are left out of the load.</p>}
      {b.interferers.length > 0 && <p className="note">Overlapping yours: {b.interferers.slice(0, 5).map((i) => `${i.ssid} (${i.signalPct}%)`).join(', ')}</p>}
    </Card>)}</div>
    {pro && <Card title="Nearby access points" sub={s.apsAt ? `Scanned at ${clock(s.apsAt)}` : undefined} wide action={<Action run={async () => { await api('/scan/wifi', 'POST'); await reload(); }}>Scan again</Action>}>
      <div className="scroll"><table><thead><tr><th>Network</th><th>Signal</th><th>Band</th><th>Channel</th><th>Security</th><th>Access point</th></tr></thead><tbody>{[...s.aps].sort((a, b) => b.signalPct - a.signalPct).map((a) => <tr key={a.bssid + a.channel}><td>{a.ssid || <i>Hidden</i>}</td><td>{a.signalPct}%</td><td>{a.band}</td><td>{a.channel}</td><td>{a.authentication}</td><td className="mono">{a.bssid}</td></tr>)}</tbody></table></div>
      <p className="note">Load is relative received signal from other networks at this PC's location. Windows does not report channel width, so 5 GHz networks are assumed to use 80 MHz. Non-Wi-Fi interference such as microwaves cannot be measured.</p>
    </Card>}
  </>;
}

const RANGES = [[1, '1 hour'], [24, '24 hours'], [168, '7 days'], [720, '30 days']] as const;
const Range = ({ v, set }: { v: number; set: (n: number) => void }) => <div className="range" role="group" aria-label="Time range">{RANGES.map(([h, l]) => <button key={h} aria-pressed={v === h} onClick={() => set(h)}>{l}</button>)}</div>;

function Internet({ s, reload, pro }: PageProps) {
  const [hours, setHours] = useState(1);
  const h = useHistory(hours, s.now);
  return <>
    <Range v={hours} set={setHours} />
    <div className="grid two">{([['Internet', s.stability.internet, h?.internet], ['Router', s.stability.gateway, h?.gateway]] as const).map(([name, x, pts]) => <Card key={name} title={`${name} delay`} sub={`Last hour: average ${millis(x.avgMs)}, jitter ${millis(x.jitterMs)}, ${x.lossPct.toFixed(1)}% lost`} action={<Status level={quality[x.verdict]}>{x.verdict}</Status>}><LineChart label={`${name} delay`} series={latency(name, pts)} format={(n) => millis(n)} /></Card>)}</div>
    {pro && <Card title="DNS" sub={s.dns ? `Checked at ${clock(s.dns.checkedAt)}` : 'Not checked yet'} wide action={<Action run={async () => { await api('/check/dns', 'POST'); await reload(); }}>Check again</Action>}>
      <ul className="rows">{s.dns?.servers.map((d) => <li key={d.server}><b>{d.server}</b><span>{d.error ? `Failed: ${d.error}` : `${d.ms} ms`}</span></li>)}</ul>
      {s.dns && <p className="note">Ad and tracker hosts blocked: {s.dns.blockedHosts.length} of {s.dns.testedHosts.length}. Invents answers for missing names: {s.dns.hijacksMissing === undefined ? 'could not test' : s.dns.hijacksMissing ? 'yes' : 'no'}.</p>}
    </Card>}
  </>;
}

function Bandwidth({ s }: PageProps) {
  const [hours, setHours] = useState(1);
  const h = useHistory(hours, s.now);
  return <><Range v={hours} set={setHours} /><Card title="Traffic on this PC" sub={`${s.network?.interfaceAlias ?? 'No connection'}. Other devices' traffic never passes through this PC, so it cannot be counted here.`} wide><LineChart height={260} label="Download and upload on this PC" series={traffic(h)} format={bits} /></Card></>;
}

function DoorScan({ s, reload }: { s: AppState; reload: () => Promise<void> }) {
  const { list, running, result: r } = s.doors, name = (mac: string, ip: string) => { const d = s.devices.find((x) => x.mac === mac); return d ? `${deviceName(d)} (${ip})` : ip; };
  const hits = (r?.devices ?? []).filter((d) => d.doors.length);
  return <Card title="Check my devices for open doors" sub={running ? `Checked ${running.done} of ${running.total} devices` : r ? `Last checked ${when(r.at)}: ${r.devices.length} devices` : 'Looks for risky services on your devices. Takes a few seconds.'} wide action={<Action kind="primary" run={async () => { const t = setInterval(() => void reload(), 1500); try { await api('/security/scan', 'POST'); } finally { clearInterval(t); await reload(); } }}>Start check</Action>}>
    {r && (hits.length ? <ul className="findings">{hits.flatMap((d) => d.doors.map((p) => list.find((x) => x.port === p)!).sort((a, b) => ['critical', 'warning', 'info'].indexOf(a.risk) - ['critical', 'warning', 'info'].indexOf(b.risk)).map((o) => <li key={d.mac + o.port}><Status level={o.risk} /><div><b>{o.name} on {name(d.mac, d.ip)}</b><p>{o.why}</p></div></li>))}</ul> : <p>None of the checked services is open.</p>)}
    <p className="note">Checks {list.length} well-known services by trying to connect. No passwords are tried. Protected routers are skipped. This is not a virus scan.</p></Card>;
}
function Checkup({ s, go, reload }: PageProps) {
  return <><Card title="Security findings" sub="Each result states the evidence behind it." wide><Findings list={s.findings} />
    {!s.upnpScanned && <p className="note">UPnP has not been checked yet. <button className="link" onClick={() => go('network/devices')}>Run a network scan</button> to include it.</p>}
    <p className="note">Your main router's own firewall, firmware and admin settings are not checked, because RouterDeck never logs in to it.</p></Card><DoorScan s={s} reload={reload} /></>;
}

function Tests() {
  const [host, setHost] = useState('1.1.1.1');
  const [out, setOut] = useState('');
  const test = (kind: string) => async () => { setOut(''); setOut((await api<{ output: string }>('/diagnose', 'POST', { kind, host })).output); };
  return <Card title="Connection tests" sub="Run from this PC." wide>
    <label className="field">Host name or IPv4 address<input value={host} onChange={(e) => setHost(e.target.value)} spellCheck={false} /></label>
    <div className="buttons"><Action kind="primary" run={test('ping')}>Ping</Action><Action run={test('dns')}>DNS lookup</Action><Action run={test('trace')}>Trace route</Action></div>
    <pre aria-live="polite">{out || 'Results appear here. A trace can take up to a minute.'}</pre></Card>;
}


const PLACES = [['devices', 'Devices'], ['speed', 'Speed'], ['wifi', 'Wi-Fi around me'], ['checkup', 'Checkup'], ['tests', 'Tests']] as const;
export function NetworkPage(p: PageProps) {
  const at = p.sub || 'devices';
  return <>
    <Segments label="My network" value={at} items={PLACES.filter(([id]) => p.pro || id !== 'tests' || at === 'tests')} set={(v) => p.go(`network/${v}`)} />
    {at === 'speed' ? <><Internet {...p} /><Bandwidth {...p} /></> : at === 'wifi' ? <Wifi {...p} /> : at === 'checkup' ? <Checkup {...p} /> : at === 'tests' ? <Tests /> : <><Devices {...p} />{p.pro && <MapCard {...p} />}</>}
  </>;
}
