import { useEffect, useState } from 'react';
import { ArrowLeft, Check, ExternalLink, Plus, Router, Search } from 'lucide-react';
import { api, when, type AppState } from './api.ts';
import { guidesFor } from './guides.ts';
import { currentStep, journey, runsOpenWrt, type Fleet } from './journey.ts';
import { FilterPanel, ModePanel, ProtectPanel, VpnPanel, WifiPanel, PasswordField, type View } from './router-panels.tsx';
import { FirmwareFinder } from './finder.tsx';
import { InstallStep } from './install.tsx';
import { Action, Card, Segments, Stat, Status, Steps, type PageProps } from './ui.tsx';

const LEVEL: Record<Fleet['verdict']['status'], ['good' | 'warning' | 'critical' | 'info', string]> = { supported: ['good', 'OpenWrt works'], experimental: ['warning', 'Works partly'], eol: ['warning', 'Older support only'], 'vendor-only': ['info', 'Own firmware only'], unsupported: ['info', 'Own firmware only'], unknown: ['info', 'Check the version'] };

export function RoutersPage(p: PageProps) {
  const [id, tab] = p.sub.split('/');
  if (id === 'add') return <AddRouter {...p} />;
  const f = p.s.fleet.find((x) => x.id === id);
  if (f) return <RouterPage key={f.id} {...p} f={f} tab={tab ?? ''} />;
  return <>
    <div className="cards">{p.s.fleet.map((x) => { const step = currentStep(x), steps = journey(x), done = steps.filter((y) => y.done).length; return <button key={x.id} className="router" onClick={() => p.go(`routers/${x.id}`)}>
      <span className="top"><Router size={24} aria-hidden />{x.managed ? <Status level="good">Connected</Status> : x.ip ? <Status level="info">{runsOpenWrt(x) ? 'Not signed in' : 'Added'}</Status> : <span className="muted">Not connected yet</span>}</span>
      <b>{x.name}</b><span className="muted">{step ? `Next: ${step.title.toLowerCase()}` : 'All set'}</span><span className="bar-line" role="img" aria-label={`${done} of ${steps.length} steps done`}><i style={{ width: `${(done / steps.length) * 100}%` }} /></span></button>; })}
      <button className="router add" onClick={() => p.go('routers/add')}><Plus size={26} aria-hidden /><b>Add a router</b><span className="muted">Any brand. The app finds out what it can do.</span></button></div>
    <Card title="Look up any router" sub={`${p.s.catalog.routers.toLocaleString()} models from ${p.s.catalog.brands} brands. Handy before you buy one.`} wide><Lookup onPick={async (m) => { const r = await api<{ id: string }>('/fleet', 'POST', { model: m }); await p.reload(); p.go(`routers/${r.id}`); }} /></Card>
    <FirmwareFinder models={p.s.catalog.files} />
  </>;
}

interface Hit { model: string; name: string; status: Fleet['verdict']['status']; note: string; guided: boolean }
function Lookup({ onPick, start = '' }: { onPick: (model: string) => Promise<void>; start?: string }) {
  const [q, setQ] = useState(start), [hits, setHits] = useState<Hit[]>([]);
  useEffect(() => { let live = true; const t = setTimeout(() => void api<Hit[]>(`/catalog?q=${encodeURIComponent(q)}`).then((h) => { if (live) setHits(h); }).catch(() => undefined), 200); return () => { live = false; clearTimeout(t); }; }, [q]);
  return <><label className="search"><Search size={17} aria-hidden /><input type="search" value={q} placeholder="Brand and model, for example TP-Link Archer C7" aria-label="Search routers" onChange={(e) => setQ(e.target.value)} /></label>
    <ul className="rows hits">{hits.slice(0, q ? 12 : 5).map((h) => <li key={h.model}><div><b>{h.name}</b><small>{h.note}</small></div>{!h.guided && <Status level={LEVEL[h.status][0]}>{LEVEL[h.status][1]}</Status>}<Action run={() => onPick(h.model)}>Add</Action></li>)}</ul>
    {q && hits.length === 0 && <p className="note">Not in the list. Choose the closest name, or add it as "Other OpenWrt router" if it runs OpenWrt. <Action run={() => onPick('other')}>Add as other</Action></p>}</>;
}

type Found = { found: true; ip: string; detected?: Fleet['detected']; openwrt: boolean; existing?: string; suggestion?: string } | { found: false; reason: 'cable' | 'address' | 'router' };
export function AddRouter({ s, reload, go, target }: PageProps & { target?: Fleet }) {
  const [spare, setSpare] = useState(false), [found, setFound] = useState<Found>(), [pick, setPick] = useState(false);
  const port = s.ports.find((p) => p.connected) ?? s.ports[0], cable = port?.connected ?? false, wrongWay = port !== undefined && (s.system === 'windows' ? port.metric < 200 : s.system === 'linux' && port.connected && port.metric > 0 && port.metric < 1000);
  const save = async (model: string, f: Extract<Found, { found: true }>) => {
    const id = target?.id ?? f.existing ?? (await api<{ id: string }>('/fleet', 'POST', { model })).id, now = (await api<AppState>('/state')).fleet.find((x) => x.id === id)!;
    // An R8000 names itself exactly, so its version needs no label check.
    const revision = now.revision || (now.revisions.includes(f.detected?.model ?? '') ? f.detected!.model! : '');
    await api(`/fleet/${id}`, 'PUT', { revision, ip: f.ip, notes: now.notes, spare: true }); await api(`/fleet/${id}/inspect`, 'POST'); await reload(); go(`routers/${id}`);
  };
  const look = async () => { setPick(false); const r = await api<Found>('/discover', 'POST'); await reload(); setFound(r); if (r.found && target) await save(target.model, r); else if (r.found && (r.existing || r.suggestion)) await save(r.suggestion ?? 'other', r); else if (r.found && r.openwrt) await save('other', r); else if (r.found) setPick(true); };
  const WHY = { cable: 'No cable is connected. Check both ends, and that the router is switched on.', address: 'The router is not giving this computer an address. Wait two minutes after switching it on. If nothing changes, hold its Reset button for 10 seconds.', router: 'Something is connected, but no router answers yet. Wait a minute and try again.' };
  return <>
    <button className="back" onClick={() => go('routers')}><ArrowLeft size={16} aria-hidden />My routers</button>
    <Card title={target ? `Connect ${target.name}` : 'Add a router'} sub="One router at a time. It does not need internet." wide>
      <ol className="setup">
        <li className={!wrongWay ? 'done' : 'now'}><b>Keep your internet on Wi-Fi</b>{wrongWay ? <><p>Without this, your computer may use the new router for internet and go offline.</p><Action kind="primary" run={async () => { await api('/network/prefer-wifi', 'POST'); await reload(); }}>Do it for me</Action></> : <p>{s.system === 'windows' ? 'Done.' : 'Stay connected to your home Wi-Fi while you use the cable.'}</p>}</li>
        <li className={cable ? 'done' : 'now'}><b>Plug it in</b><p>{port ? <>Cable from this computer to a <b>numbered port</b> on the router, not the one marked Internet or WAN. Use its own power adapter and switch it on.</> : 'This computer has no network port. Use a USB network adapter.'}</p><p className="note">{cable ? 'Cable connected.' : 'Waiting for the cable.'}</p></li>
        <li className="now"><b>Find it</b><label className="check"><input type="checkbox" checked={spare} onChange={(e) => setSpare(e.target.checked)} />This is a spare router, not the one that gives my home internet</label>
          <div className="buttons">{spare ? <Action kind="primary" run={look}>Find my router</Action> : <button disabled>Find my router</button>}</div>
          {found && !found.found && <div className="result warning" role="status"><Status level="warning">Not found yet</Status><p>{WHY[found.reason]}</p></div>}
          {pick && found?.found && <div className="result info" role="status"><Status level="info">Found a router{found.detected?.model ? ` that calls itself ${found.detected.model}` : ''}</Status><p>It does not say exactly which model it is. Search for the name on its label:</p><Lookup start={found.detected?.model ?? ''} onPick={(m) => save(m, found)} /></div>}</li>
      </ol></Card>
    {(target?.model === 'pixlink' || !target) && <p className="note">A repeater without a network port, such as many PIX-LINK models, cannot be found by cable. {target ? <button className="link" onClick={() => void api(`/fleet/${target.id}`, 'PUT', { revision: target.revision || 'Other', ip: '', notes: target.notes, spare: true }).then(reload).then(() => go(`routers/${target.id}/use`))}>Show me how to use it</button> : 'Look it up on the previous page instead.'}</p>}
  </>;
}

function RouterPage(p: PageProps & { f: Fleet; tab: string }) {
  const { f, go, tab, s, pro } = p, steps = journey(f), now = currentStep(f), m = f.managed, ready = m !== undefined && (!now || now.id === 'wifi' || now.id === 'protect');
  if (tab === 'stock' && f.model === 'r8000') return <><button className="back" onClick={() => go(`routers/${f.id}`)}><ArrowLeft size={16} aria-hidden />{f.name}</button><InstallStep {...p} stock /></>;
  if ((!f.ip || tab === 'find') && tab !== 'use') return <AddRouter {...p} target={f} />;
  return <>
    <button className="back" onClick={() => go('routers')}><ArrowLeft size={16} aria-hidden />My routers</button>
    <div className="hero"><div><h1>{f.name}</h1><p>{m ? `${m.board.release.replace(/ r\d.*$/, '')}, ${m.mode === 'ap' ? 'access point' : m.mode}` : f.detected?.firmware ? `Firmware ${f.detected.firmware}` : f.ip ? `At ${f.ip}` : 'Not connected yet'}</p></div>{m ? <Status level={m.error ? 'warning' : 'good'}>{m.error ? 'Not answering' : 'Connected'}</Status> : null}</div>
    {now && tab !== 'use' && <ol className="path" aria-label="Steps">{steps.map((x) => <li key={x.id} className={x.done ? 'done' : x.id === now.id ? 'now' : ''} aria-current={x.id === now.id ? 'step' : undefined}>{x.done ? <Check size={14} aria-label="Done" /> : null}{x.title}</li>)}</ol>}
    {!ready && (now?.id === 'version' && tab !== 'use' ? <Version {...p} /> : now?.id === 'firmware' ? <InstallStep {...p} /> : now?.id === 'signin' ? <SignIn {...p} /> : now?.id === 'password' ? <Controls {...p} only="password" /> : now?.id === 'found' && tab !== 'use' ? <Card title="The router does not answer" sub={`Nothing replied at ${f.ip}.`} wide><ol className="numbered"><li>Is it switched on? Give it two minutes.</li><li>Is the cable in a numbered port, and only this router connected?</li><li>Its address may have changed. Finding it again solves that.</li></ol><div className="buttons"><Action kind="primary" run={async () => { await api(`/fleet/${f.id}/inspect`, 'POST'); await p.reload(); }}>Try again</Action><button onClick={() => go(`routers/${f.id}/find`)}>Find it again</button><button onClick={() => go(`routers/${f.id}/use`)}>Show me what it can do</button></div></Card> : <Use {...p} />)}
    {ready && <Controls {...p} hint={now?.id === 'wifi' ? 'Next: set up its Wi-Fi below.' : now?.id === 'protect' ? 'Next: turn on filtering below.' : undefined} />}
    {(pro || !m) && <Details {...p} />}
    {s.changes.some((c) => c.fleet_id === f.id) && pro && <Card title="Change history" wide><ul className="rows">{s.changes.filter((c) => c.fleet_id === f.id).slice(0, 12).map((c) => <li key={c.id}><b>{c.title}</b><span>{({ kept: 'Kept', undone: 'Undone', failed: 'Failed', applied: 'In progress' } as Record<string, string>)[c.outcome] ?? c.outcome}, {when(c.ts)}</span></li>)}</ul></Card>}
  </>;
}

function Version({ f, reload }: PageProps & { f: Fleet }) {
  return <Card title="What does the label say?" sub={f.labelHint} wide><p>{f.verdict.summary}</p><div className="modes">{f.revisions.map((r) => <button key={r} onClick={() => void api(`/fleet/${f.id}`, 'PUT', { revision: r, ip: f.ip, notes: f.notes, spare: f.spare }).then(reload)}><b>{r}</b></button>)}</div></Card>;
}
function SignIn({ s, f, reload, go, pro }: PageProps & { f: Fleet }) {
  const saved = s.remembered.includes(f.id), [password, setPassword] = useState(''), [remember, setRemember] = useState(false), [http, setHttp] = useState(false), [failed, setFailed] = useState(false);
  useEffect(() => { if (saved) void api(`/fleet/${f.id}/connect`, 'POST', { saved: true }).then(reload).catch(() => setFailed(true)); }, [saved]);
  if (saved && !failed) return <Card title="Signing in" wide><p role="status">Connecting to {f.name}…</p></Card>;
  return <Card title="Sign in to the router" sub="Connect it to this computer with the cable, or be on its network." wide>
    {failed && <Status level="warning">The router did not answer, or its password changed.</Status>}
    <label className="field pick">Router password<input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /><small>Just installed OpenWrt? Leave it empty.</small></label>
    {s.canRemember && <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Stay signed in on this computer</label>}
    {pro && <label className="check"><input type="checkbox" checked={http} onChange={(e) => setHttp(e.target.checked)} />Allow an unencrypted connection over a direct cable</label>}
    <div className="buttons"><Action kind="primary" run={async () => { await api(`/fleet/${f.id}/connect`, 'POST', { password, remember, allowHttp: http }); setPassword(''); await reload(); }}>Sign in</Action><button onClick={() => go('help/signin')}>I forgot it</button></div></Card>;
}

function Use({ s, f }: PageProps & { f: Fleet }) {
  const gw = s.network?.gateway.split('.').slice(0, 3).join('.'), taken = new Set(s.devices.map((d) => d.ip)), free = gw && [250, 249, 248, 247, 246].map((n) => `${gw}.${n}`).find((ip) => !taken.has(ip));
  return <>
    <Card title="What it can do" sub={f.verdict.summary} wide action={<Status level={LEVEL[f.verdict.status][0]}>{LEVEL[f.verdict.status][1]}</Status>}>
      <p>This router runs its own firmware, so you change its settings on its own page. Pick what you want and follow the steps.</p>{f.ip && <div className="buttons"><a className="button primary" href={`http://${f.ip}`} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden />Open its own page</a></div>}
      {free && <p className="note">A free address on your home network right now: <b>{free}</b></p>}</Card>
    {guidesFor(f.model, f.verdict.status, f.verdict.firmware).map((g, i) => <Card key={g.title} title={g.title} sub={g.about} wide><details open={i === 0}><summary>Show the steps</summary><Steps items={g.steps} />{g.note && <p className="note">{g.note}</p>}</details></Card>)}
  </>;
}
function Details({ s, f, reload, go, pro }: PageProps & { f: Fleet }) {
  const [notes, setNotes] = useState(f.notes), [ask, setAsk] = useState(false), [file, setFile] = useState<File>(), backups = s.backups.filter((b) => b.fleet_id === f.id);
  return <Card title="Details and backups" wide><details><summary>Show</summary>
    <dl><dt>Address</dt><dd>{f.ip || 'Unknown'}</dd>{f.revision && <><dt>Version</dt><dd>{f.revision}</dd></>}<dt>Firmware advice</dt><dd>{f.verdict.firmware}</dd><dt>Wi-Fi</dt><dd>{f.verdict.wifi}</dd><dt>Way back</dt><dd>{f.verdict.recovery}</dd>{f.verdict.sources.length > 0 && <><dt>Sources</dt><dd>{f.verdict.sources.map((u) => <span key={u}><a href={u} target="_blank" rel="noreferrer">{new URL(u).hostname}</a> </span>)}</dd></>}</dl>
    <label className="field">Notes<input value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (notes !== f.notes) void api(`/fleet/${f.id}`, 'PUT', { revision: f.revision, ip: f.ip, notes, spare: f.spare }).then(reload); }} /></label>
    <h3>Settings backups</h3>{backups.length ? <ul className="rows">{backups.map((b) => <li key={b.id}><div><b>{when(b.ts)}</b><small>{b.note || b.filename}</small></div><a className="button" href={`/api/backups/${b.id}`} download>Save a copy</a><Action run={async () => { await api(`/backups/${b.id}`, 'DELETE'); await reload(); }}>Delete</Action></li>)}</ul> : <p className="note">None yet. One is saved by itself before every change on an OpenWrt router.</p>}
    {pro && <div className="buttons"><input type="file" aria-label="Backup file" onChange={(e) => setFile(e.target.files?.[0])} /><Action done="Stored" run={async () => { if (!file) throw new Error('Choose a file first.'); await api(`/fleet/${f.id}/backup?${new URLSearchParams({ name: file.name })}`, 'POST', file); await reload(); }}>Store a file</Action></div>}
    <h3>This router</h3><div className="buttons">{f.managed && <Action run={async () => { await api(`/fleet/${f.id}/disconnect`, 'POST'); await reload(); }}>Sign out</Action>}{f.mac && <Action run={async () => { await api(`/fleet/${f.id}/forget`, 'POST'); await api(`/fleet/${f.id}/inspect`, 'POST').catch(() => undefined); await reload(); }}>I reset or replaced it</Action>}<button onClick={() => go(`routers/${f.id}/find`)}>Find it again</button>{f.model === 'r8000' && f.mac && <button onClick={() => go(`routers/${f.id}/stock`)}>Put Netgear's firmware back</button>}{ask ? <><Action kind="danger" run={async () => { await api(`/fleet/${f.id}`, 'DELETE'); await reload(); go('routers'); }}>Remove from my list</Action><button onClick={() => setAsk(false)}>Keep</button></> : <button onClick={() => setAsk(true)}>Remove</button>}</div>
  </details></Card>;
}

interface Preview { planId: string; title: string; explain: string; diff: { where: string; before: string; after: string }[]; warnings: string[]; seconds: number }
const TABS = [['wifi', 'Wi-Fi'], ['filter', 'Filtering'], ['protect', 'Protection'], ['mode', 'How it works'], ['vpn', 'VPN'], ['status', 'Status']] as const;
function Controls({ s, f, reload, go, tab, pro, only, hint }: PageProps & { f: Fleet; tab: string; only?: 'password'; hint?: string }) {
  const m: View = f.managed!, [preview, setPreview] = useState<Preview>(), [pw, setPw] = useState(''), at = TABS.some(([t]) => t === tab) ? tab : currentStep(f)?.id === 'protect' ? 'filter' : 'wifi';
  if (only === 'password') return <Card title="Give the router a password" sub="Right now, anyone who connects to it can change it." wide><PasswordField label="New router password" value={pw} set={setPw} placeholder="10 characters or more" /><div className="buttons"><Action kind="primary" run={async () => { await api(`/fleet/${f.id}/password`, 'POST', { password: pw }); await reload(); }}>Set password</Action></div></Card>;
  const propose = async (kind: string, params: object) => { setPreview(await api<Preview>(`/fleet/${f.id}/plan`, 'POST', { kind, params })); document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' }); };
  const panel = { id: f.id, m, o: s.options, propose, reload, pro, avoid: s.aps.filter((a) => a.band === '2.4 GHz' && a.signalPct > 40).map((a) => a.channel) }, mb = (n: number) => `${Math.round(n / 1048576)} MB`;
  return <>
    {m.error && <div className="banner bad" role="alert"><p>{m.error}</p><button onClick={() => go('help/lost')}>What to do</button></div>}
    {preview && <Card title={preview.title} sub={preview.explain} wide action={<Status level="info">Nothing changed yet</Status>}>
      {preview.warnings.length > 0 && <ul className="warnings">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <details open={pro}><summary>Exact changes ({preview.diff.length})</summary><div className="scroll"><table><thead><tr><th>Setting</th><th>Now</th><th>After</th></tr></thead><tbody>{preview.diff.map((d) => <tr key={d.where}><td className="mono">{d.where}</td><td>{d.before}</td><td>{d.after}</td></tr>)}</tbody></table></div></details>
      <p className="note">You get {preview.seconds} seconds to try it. If you do not press Keep, the router goes back by itself.</p>
      <div className="buttons"><Action kind="primary" run={async () => { await api('/change/apply', 'POST', { planId: preview.planId }); setPreview(undefined); await reload(); }}>Apply</Action><button onClick={() => setPreview(undefined)}>Cancel</button></div></Card>}
    {hint && !preview && <p className="hint">{hint}</p>}
    <Segments label="Router settings" value={at} items={TABS.filter(([t]) => pro || !['vpn', 'status'].includes(t) || at === t)} set={(t) => { setPreview(undefined); go(`routers/${f.id}/${t}`); }} />
    <div className="grid two" key={at}>{at === 'filter' ? <FilterPanel {...panel} /> : at === 'protect' ? <ProtectPanel {...panel} /> : at === 'mode' ? <ModePanel {...panel} /> : at === 'vpn' ? <VpnPanel {...panel} /> : at === 'status' ? <>
      <div className="stats wide"><Stat label="Load" value={m.system.load.toFixed(2)} note={`On for ${Math.floor(m.system.uptime / 3600)} h ${Math.floor(m.system.uptime / 60) % 60} min`} /><Stat label="Memory free" value={mb(m.system.memAvailable)} note={`of ${mb(m.system.memTotal)}`} /><Stat label="Storage free" value={mb(m.system.rootFree)} note={`of ${mb(m.system.rootTotal)}`} /><Stat label="Connection" value={m.encrypted ? 'Encrypted' : 'Open'} note={m.ip} /></div>
      <Card title="Interfaces"><ul className="rows">{m.interfaces.map((i) => <li key={i.name}><b>{i.name}</b><span>{i.up ? i.addresses.join(', ') || 'Up' : 'Down'}</span></li>)}</ul></Card><Card title="Devices on this router">{m.leases.length ? <ul className="rows">{m.leases.map((l) => <li key={l.mac + l.ip}><b>{l.hostname || l.mac}</b><span>{l.ip}</span></li>)}</ul> : <p className="empty">None have asked it for an address.</p>}</Card></> : <WifiPanel {...panel} />}</div>
  </>;
}
