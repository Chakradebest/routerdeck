import { useEffect, useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { api, when, type AppState } from './api.ts';
import type { PageProps } from './pages.tsx';
import { Action, Card, Stat, Status } from './ui.tsx';
import { FilterPanel, ModePanel, ProtectPanel, VpnPanel, WifiPanel } from './router-panels.tsx';

type Fleet = AppState['fleet'][number];
interface Preview { planId: string; title: string; explain: string; diff: { where: string; before: string; after: string }[]; warnings: string[]; seconds: number }

export function PendingBar({ s, reload }: { s: AppState; reload: () => Promise<void> }) {
  const p = s.pending;
  const [now, setNow] = useState(Date.now());
  const [seen, setSeen] = useState(0);
  const open = p && !['kept', 'undone', 'failed'].includes(p.phase);
  useEffect(() => { if (!open) return; const t = setInterval(() => { setNow(Date.now()); void reload(); }, 1000); return () => clearInterval(t); }, [open, reload]);
  if (!p || (!open && seen === p.deadline)) return null;
  const left = Math.max(0, Math.ceil((p.deadline - now) / 1000));
  return <div className={`pending ${p.phase}`} role="alert"><div><b>{p.title}</b><p>{p.message}{open && p.deadline > 0 && ` ${left} seconds left.`}</p>{p.check && p.phase === 'waiting' && <Status level={p.check.ok ? 'good' : 'warning'}>{p.check.text}</Status>}</div>
    {p.phase === 'waiting' && <div className="buttons"><Action kind="primary" run={async () => { await api('/change/keep', 'POST'); await reload(); }}>Keep change</Action><Action run={async () => { await api('/change/undo', 'POST'); await reload(); }}>Let it undo</Action></div>}
    {!open && <button onClick={() => setSeen(p.deadline)}>Close</button>}</div>;
}

function Review({ p, close, reload }: { p: Preview; close: () => void; reload: () => Promise<void> }) {
  return <Card title={p.title} sub={p.explain} wide action={<Status level="info">Nothing sent yet</Status>}>
    <div className="scroll"><table><thead><tr><th>Setting</th><th>Now</th><th>After</th></tr></thead><tbody>{p.diff.map((d) => <tr key={d.where}><td className="mono">{d.where}</td><td>{d.before}</td><td>{d.after}</td></tr>)}</tbody></table></div>
    {p.warnings.length > 0 && <ul className="warnings">{p.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
    <p className="note">RouterDeck first saves the router's settings under Backups. After applying you have {p.seconds} seconds to keep the change, otherwise the router undoes it by itself.</p>
    <div className="buttons"><Action kind="primary" run={async () => { await api('/change/apply', 'POST', { planId: p.planId }); close(); await reload(); }}>Apply change</Action><button onClick={close}>Cancel</button></div>
  </Card>;
}

function Connect({ f, reload, go }: { f: Fleet; reload: () => Promise<void>; go: PageProps['go'] }) {
  const [password, setPassword] = useState(''), [allowHttp, setAllow] = useState(false);
  const [anyway, setAnyway] = useState(false), original = f.detected?.model !== undefined && !/openwrt|luci/i.test(f.detected.model);
  if (original && !anyway) return <Card title={`${f.name} still runs its original firmware`} sub="It cannot be controlled from here yet." wide>
    <p>{f.id === 'r8000' ? 'Install OpenWrt first. Then Wi-Fi, filtering, protection, repeater mode and VPN appear on this page.' : 'Controls need OpenWrt. See the Routers page for what is possible with this one.'}</p>
    <div className="buttons"><button className="primary" onClick={() => go(f.id === 'r8000' ? 'install' : 'fleet')}>{f.id === 'r8000' ? 'Install OpenWrt' : 'Open Routers'}</button><button onClick={() => setAnyway(true)}>It already runs OpenWrt</button></div></Card>;
  return <Card title={`Connect to ${f.name}`} sub={f.ip ? `At ${f.ip}. Only routers running OpenWrt can be controlled.` : 'No address recorded yet.'} wide>
    {!f.ip || !f.spare ? <><p>Record its IP address on the Routers page and confirm that it is a spare router.</p><div className="buttons"><button onClick={() => go('fleet')}>Open Routers</button><button onClick={() => go('connect')}>How to connect it</button><button onClick={() => go('install')}>Install OpenWrt</button></div></> : <>
      <div className="form"><label className="field">Router password (user "root")<input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /></label></div>
      <label className="check"><input type="checkbox" checked={allowHttp} onChange={(e) => setAllow(e.target.checked)} />Allow unencrypted if it offers nothing else (only over a direct cable)</label>
      <div className="buttons"><Action kind="primary" run={async () => { await api(`/fleet/${f.id}/connect`, 'POST', { password, allowHttp }); setPassword(''); await reload(); }}>Connect</Action></div>
      <p className="note">A freshly installed OpenWrt has no password, so leave it empty. The password stays in memory until you disconnect or stop RouterDeck, and is never saved.</p></>}
  </Card>;
}

const TABS = [['wifi', 'Wi-Fi', WifiPanel], ['filter', 'Filtering', FilterPanel], ['protect', 'Protection', ProtectPanel], ['mode', 'Mode', ModePanel], ['vpn', 'VPN', VpnPanel]] as const;

export function ControlsPage({ s, reload, go }: PageProps) {
  const [id, setId] = useState(s.fleet.find((f) => f.managed)?.id ?? s.fleet.find((f) => f.ip && f.spare)?.id ?? s.fleet[0]!.id);
  const [preview, setPreview] = useState<Preview>(), [tab, setTab] = useState<string>('wifi');
  const Panel = TABS.find(([t]) => t === tab)![2];
  const f = s.fleet.find((x) => x.id === id)!, m = f.managed;
  const propose = async (kind: string, params: object) => { setPreview(await api<Preview>(`/fleet/${id}/plan`, 'POST', { kind, params })); scrollTo({ top: 0, behavior: 'smooth' }); };
  const mb = (n: number) => `${Math.round(n / 1048576)} MB`;
  return <>
    <label className="field pick">Router<select value={id} onChange={(e) => { setId(e.target.value); setPreview(undefined); }}>{s.fleet.map((x) => <option key={x.id} value={x.id}>{x.name}{x.managed ? ' (connected)' : ''}</option>)}</select></label>
    {preview && <Review p={preview} close={() => setPreview(undefined)} reload={reload} />}
    {!m ? <Connect key={id} f={f} reload={reload} go={go} /> : <>
      {m.error && <div className="banner bad" role="alert">{m.error}</div>}
      <div className="stats"><Stat label={m.board.model} value={m.board.release.replace(/ r\d.*$/, '')} note={m.encrypted ? 'Encrypted connection' : 'Unencrypted connection'} /><Stat label="Load" value={m.system.load.toFixed(2)} note={`Up ${Math.floor(m.system.uptime / 3600)} h ${Math.floor(m.system.uptime / 60) % 60} min`} /><Stat label="Memory free" value={mb(m.system.memAvailable)} note={`of ${mb(m.system.memTotal)}`} /><Stat label="Storage free" value={mb(m.system.rootFree)} note={`of ${mb(m.system.rootTotal)}`} /></div>
      {m.noPassword && tab !== 'protect' && <div className="banner bad" role="alert"><p>This router has no password. Set one first.</p><button onClick={() => setTab('protect')}>Set password</button></div>}
      <div className="range" role="tablist" aria-label="Router settings">{TABS.map(([t, label]) => <button key={t} role="tab" aria-selected={tab === t} aria-pressed={tab === t} onClick={() => setTab(t)}>{label}</button>)}</div>
      <div className="grid two" key={`${id}${tab}`}><Panel id={id} m={m} o={s.options} propose={propose} reload={reload} avoid={s.aps.filter((a) => a.band === '2.4 GHz' && a.signalPct > 40).map((a) => a.channel)} /></div>
      <div className="grid two">
        <Card title="Interfaces"><ul className="rows">{m.interfaces.map((i) => <li key={i.name}><b>{i.name}</b><span>{i.up ? i.addresses.join(', ') || 'Up' : 'Down'}</span></li>)}</ul></Card>
        <Card title="Address leases">{m.leases.length ? <ul className="rows">{m.leases.map((l) => <li key={l.mac + l.ip}><b>{l.hostname || l.mac}</b><span>{l.ip}</span></li>)}</ul> : <p className="empty">No devices have asked this router for an address.</p>}</Card></div>
      <div className="buttons"><Action run={async () => { await api(`/fleet/${id}/disconnect`, 'POST'); setPreview(undefined); await reload(); }}>Disconnect</Action></div></>}
    {s.changes.length > 0 && <Card title="Change history" wide><ul className="rows">{s.changes.slice(0, 12).map((c) => <li key={c.id}><b>{c.title}</b><span>{({ kept: 'Kept', undone: 'Undone', failed: 'Failed', applied: 'In progress' } as Record<string, string>)[c.outcome] ?? c.outcome}, {when(c.ts)}</span></li>)}</ul></Card>}
  </>;
}

const DEFAULTS = [['Netgear R8000', '192.168.1.1', 'Hold Reset until the power light blinks'], ['Linksys EA6900', '192.168.1.1', 'Hold Reset for about 10 seconds'], ['Linksys E2500 and E900', '192.168.1.1', 'Hold Reset for about 10 seconds'], ['PIX-LINK', 'Printed on the label', 'Hold Reset for about 10 seconds']];
const Step = ({ done, title, children }: { done?: boolean; title: string; children: React.ReactNode }) => <li>{done ? <Check size={18} className="good" aria-label="Done" /> : <Circle size={18} aria-hidden />}<div><b>{title}</b>{children}</div></li>;
export function ConnectPage({ s, go }: PageProps) {
  const port = s.ports.find((p) => p.connected) ?? s.ports[0];
  const [copied, setCopied] = useState(false);
  const hijacked = s.internetVia !== undefined && port !== undefined && s.internetVia === port.name;
  const router = port?.neighbours.find((n) => n.ip === port.gateway) ?? port?.neighbours[0];
  const cmd = `Set-NetIPInterface -InterfaceAlias "${port?.name ?? 'Ethernet'}" -InterfaceMetric 500`;
  return <>
    {hijacked && <div className="banner bad" role="alert"><p>This PC is sending internet traffic to the spare router. Do step 1 now, or unplug the cable.</p></div>}
    {!port ? <div className="banner"><Status level="warning">This PC has no wired network port. A USB network adapter works too.</Status></div> : <Card title="Connect a spare router" sub={`One router at a time, by cable to "${port.name}". This PC keeps its internet over Wi-Fi, and your main router is not involved.`} wide>
      <ol className="steps">
        <Step done={port.metric >= 200} title="Keep Wi-Fi as this PC's internet"><p>Windows prefers a cable, even to a router without internet. Run this once in PowerShell opened as administrator:</p><div className="cmd"><code>{cmd}</code><button onClick={() => { void navigator.clipboard.writeText(cmd).then(() => setCopied(true)); }}>{copied ? 'Copied' : 'Copy'}</button></div><p className="note">Now: {port.metric}. To go back later, use <code>-AutomaticMetric Enabled</code> in place of <code>-InterfaceMetric 500</code>.</p></Step>
        <Step title="Check the power adapter"><p>Voltage on the adapter must match the router's label. For the R8000 this is essential, because published sources disagree.</p></Step>
        <Step done={port.connected} title="Plug it in"><p>Cable from this PC to one of the router's <b>numbered LAN ports</b>, not the port marked Internet or WAN. Then power it on and wait two minutes.</p><p className="note">{port.connected ? 'A cable connection is detected.' : 'No cable connection detected yet.'}</p></Step>
        <Step done={port.connected && port.address !== '' && !port.address.startsWith('169.254.')} title="Get an address"><p>{port.address.startsWith('169.254.') ? 'The router is not handing out addresses. Reset it to factory settings, or use one of the fixed addresses it documents.' : port.address ? `This PC got ${port.address} from the router.` : 'The router should give this PC an address by itself.'}</p></Step>
        <Step done={router !== undefined} title="Find the router"><p>{router ? <>Found at <b>{router.ip}</b>. Enter this address on the Routers page, tick "This is a spare router", save, then choose Inspect.</> : 'Its address appears here once it answers.'}</p>{router && <button onClick={() => go('fleet')}>Open Routers</button>}</Step>
      </ol></Card>}
    <div className="grid two"><Card title="Usual addresses" sub="After a factory reset. A reset erases its old settings and password."><ul className="rows">{DEFAULTS.map(([a, b, c]) => <li key={a}><b>{a}</b><span>{b}<br />{c}</span></li>)}</ul></Card>
      <Card title="Good to know"><ul className="warnings"><li>The routers do not need internet for any of this.</li><li>Several of them use the same address, so connect only one at a time.</li><li>Do not connect a spare router's LAN port to your main router. Both would hand out addresses and disturb your home network.</li><li>If one does need internet, run a cable from a LAN port of the main router to the spare router's <b>Internet or WAN</b> port. That changes nothing on the main router.</li><li>A PIX-LINK is usually reached over its own Wi-Fi name. That disconnects this PC from the internet while you use it.</li></ul></Card></div>
  </>;
}
