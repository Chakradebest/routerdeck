import { useEffect, useState } from 'react';
import { Copy, Dices } from 'lucide-react';
import { api, type AppState } from './api.ts';
import { generate, KINDS, type Kind } from './passwords.ts';
import { Action, Card, Status } from './ui.tsx';

export type View = NonNullable<AppState['fleet'][number]['managed']>;
type Options = AppState['options'];
export interface PanelProps { id: string; m: View; o: Options; propose: (kind: string, params: object) => Promise<void>; reload: () => Promise<void>; avoid: number[]; pro: boolean }
const bandName = (b?: string) => (b === '2g' ? '2.4 GHz' : b === '5g' ? '5 GHz' : b ?? '');

export function PasswordField({ label, value, set, placeholder }: { label: string; value: string; set: (v: string) => void; placeholder?: string }) {
  const [kind, setKind] = useState<Kind>('words'), [copied, setCopied] = useState(false);
  return <div className="field full"><label className="field">{label}<input value={value} placeholder={placeholder} autoComplete="off" spellCheck={false} className="mono" onChange={(e) => { set(e.target.value); setCopied(false); }} /></label>
    <div className="buttons"><select aria-label="Type of password" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
      <button type="button" onClick={() => { set(generate(kind)); setCopied(false); }}><Dices size={15} aria-hidden />Create one</button>
      {value && <button type="button" onClick={() => { void navigator.clipboard.writeText(value).then(() => setCopied(true)); }}><Copy size={15} aria-hidden />{copied ? 'Copied' : 'Copy'}</button>}</div>
    <small>{KINDS.find((k) => k.id === kind)!.about}. Write it down before you apply it.</small></div>;
}
export const Toggle = ({ on, set, label, about, note }: { on: boolean; set: (v: boolean) => void; label: string; about: string; note?: string }) => <label className="toggle"><input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} /><span><b>{label}</b><small>{about}{note && <em> {note}</em>}</small></span></label>;
const Security = ({ o, value, set, label = 'Security', keyOnly }: { o: Options; value: string; set: (v: string) => void; label?: string; keyOnly?: boolean }) => { const list = o.security.filter((x) => !keyOnly || x.key); return <label className="field">{label}<select value={value} onChange={(e) => set(e.target.value)}>{list.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select><small>{list.find((x) => x.id === value)?.about}</small></label>; };

function QuickWifi({ m, o, propose, avoid }: PanelProps) {
  const free = m.radios.filter((r) => r.joined === undefined && (r.band === '2g' || r.band === '5g'));
  const [q, setQ] = useState({ ssid: 'MyWiFi', key: '', encryption: 'psk2+ccmp', country: m.radios.find((r) => r.country)?.country ?? '', sameName: false });
  if (!free.length) return null;
  return <Card title="Set up all Wi-Fi at once" sub={`Turns on ${free.length === 1 ? 'the free radio' : `all ${free.length} free radios`} with one password. Channels are chosen for you.`} wide><div className="form">
    <label className="field">Name<input value={q.ssid} maxLength={26} onChange={(e) => setQ({ ...q, ssid: e.target.value })} /><small>{q.sameName ? `All networks are called ${q.ssid}` : `Becomes ${[...new Set(free.map((r) => `${q.ssid}_${r.band === '2g' ? '2G' : '5G'}`))].join(' and ')}`}</small></label>
    <Security o={o} value={q.encryption} set={(encryption) => setQ({ ...q, encryption })} /><label className="field">Country code<input value={q.country} maxLength={2} placeholder="For example NL" onChange={(e) => setQ({ ...q, country: e.target.value.toUpperCase() })} /></label>
    {o.security.find((x) => x.id === q.encryption)?.key && <PasswordField label="Wi-Fi password" value={q.key} set={(key) => setQ({ ...q, key })} placeholder="12 characters or more" />}</div>
    <label className="check"><input type="checkbox" checked={q.sameName} onChange={(e) => setQ({ ...q, sameName: e.target.checked })} />Use the same name for all, so devices switch by themselves</label>
    <div className="buttons"><Action kind="primary" run={() => propose('wifi-all', { ...q, avoid })}>Review change</Action></div></Card>;
}

export function WifiPanel(props: PanelProps) {
  const { m, o, propose } = props;
  const nets = m.networks.filter((n) => n.section !== 'rd_guest_wifi' && !n.uplink), joined = (n?: { radio: string }) => m.radios.find((r) => r.section === n?.radio)?.joined;
  const [sec, setSec] = useState((nets.find((n) => joined(n) === undefined) ?? nets[0])?.section ?? ''), net = nets.find((n) => n.section === sec), radio = m.radios.find((r) => r.section === net?.radio);
  const [w, setW] = useState({ ssid: '', key: '', encryption: 'psk2+ccmp', channel: 'auto', country: '' }), [g, setG] = useState({ ssid: '', key: '', encryption: 'psk2+ccmp', radio: '' });
  useEffect(() => { const e = net?.encryption === 'psk2' ? 'psk2+ccmp' : net?.encryption ?? ''; setW({ ssid: net?.ssid ?? '', key: '', encryption: net?.enabled && o.security.some((x) => x.id === e) ? e : 'psk2+ccmp', channel: radio?.channel ?? 'auto', country: radio?.country ?? '' }); }, [sec, net?.ssid, net?.encryption, radio?.channel, radio?.country]);
  if (!net || !radio) return <Card title="Wi-Fi" wide><p className="empty">This router reports no Wi-Fi radio.</p></Card>;
  const channels = radio.channels, live = m.radios.filter((r) => r.enabled && r.country && r.joined === undefined), needsKey = (id: string) => o.security.find((x) => x.id === id)?.key;
  return <>
    <QuickWifi {...props} />
    <Card title="Wi-Fi networks" sub="One for each radio." wide>
      <ul className="rows">{nets.map((n) => { const r = m.radios.find((x) => x.section === n.radio), on = n.enabled && r?.enabled; return r?.joined !== undefined ? <li key={n.section}><b>Busy radio</b><small>{bandName(r.band)}</small><span>Joined to {r.joined}</span></li> : <li key={n.section}><b>{n.ssid}</b><small>{bandName(r?.band)}{props.pro && `, channel ${r?.channel}`}</small><span>{on ? <Status level={n.live ? 'good' : 'warning'}>{n.live ? 'On air' : 'On, but not on air'}</Status> : 'Off'}</span>{props.pro && <button onClick={() => setSec(n.section)} aria-pressed={sec === n.section}>Edit</button>}</li>; })}</ul></Card>
    {props.pro && <Card title={`Edit "${net.ssid}"`} sub={bandName(radio.band)}><div className="form">
      <label className="field">Name<input value={w.ssid} maxLength={32} onChange={(e) => setW({ ...w, ssid: e.target.value })} /></label><Security o={o} value={w.encryption} set={(encryption) => setW({ ...w, encryption })} />
      <label className="field">Channel<select value={w.channel} onChange={(e) => setW({ ...w, channel: e.target.value })}>{[...new Set([w.channel, ...channels])].map((c) => <option key={c}>{c}</option>)}</select></label><label className="field">Country code<input value={w.country} maxLength={2} placeholder="For example NL" onChange={(e) => setW({ ...w, country: e.target.value.toUpperCase() })} /></label>
      {needsKey(w.encryption) && <PasswordField label="Wi-Fi password" value={w.key} set={(key) => setW({ ...w, key })} placeholder={net.hasKey ? 'Leave empty to keep the current one' : '12 characters or more'} />}</div>
      <div className="buttons"><Action kind="primary" run={() => propose('wifi', { section: sec, ...w, enabled: true })}>Review change</Action>{net.enabled && radio.enabled && <Action run={() => propose('wifi', { section: sec, ssid: net.ssid, encryption: net.encryption, enabled: false })}>Turn off</Action>}</div></Card>}
    <Card title="Guest Wi-Fi" sub={m.guest ? 'On' : 'Off. Guests get internet only.'}>{m.guest ? <div className="buttons"><Action run={() => propose('guest', { enabled: false })}>Remove guest network</Action></div> : live.length ? <><div className="form"><label className="field">Name<input value={g.ssid} maxLength={32} onChange={(e) => setG({ ...g, ssid: e.target.value })} /></label><label className="field">Radio<select value={g.radio || live[0]!.section} onChange={(e) => setG({ ...g, radio: e.target.value })}>{live.map((r) => <option key={r.section} value={r.section}>{bandName(r.band)} ({r.section})</option>)}</select></label><Security o={o} value={g.encryption} set={(encryption) => setG({ ...g, encryption })} />{needsKey(g.encryption) && <PasswordField label="Guest password" value={g.key} set={(key) => setG({ ...g, key })} />}</div><div className="buttons"><Action kind="primary" run={() => propose('guest', { ...g, radio: g.radio || live[0]!.section })}>Review change</Action></div></> : <p className="note">Turn on normal Wi-Fi first.</p>}</Card>
  </>;
}

const SIMPLE = ['ads', 'trackers', 'malware', 'adult', 'gambling', 'social'];
export function FilterPanel({ id, m, o, propose, pro }: PanelProps) {
  const f = m.filter;
  const [on, setOn] = useState<string[]>(f?.on ? f.active : ['ads', 'trackers', 'malware']), [safe, setSafe] = useState(f?.safeSearch ?? false), [force, setForce] = useState(f?.force ?? false);
  const [sites, setSites] = useState(m.blocked.join('\n')), [allow, setAllow] = useState<string>();
  useEffect(() => { if (f) void api<string[]>(`/fleet/${id}/allowed`).then((a) => setAllow(a.join('\n'))).catch(() => setAllow('')); }, [id]);
  if (!f) return <Card title="Filtering" wide><p>The filtering add-on is not on this router. The OpenWrt that this app installs includes it.</p><div className="buttons"><Action run={() => propose('dns-filter', { provider: 'adguard' })}>Use AdGuard DNS instead</Action></div></Card>;
  return <>
    <Card title="Ad blocking and filtering" sub={f.on && f.status === 'processing' ? 'Loading lists. This can take a few minutes.' : f.on ? `On. ${(f.domains ?? 0).toLocaleString()} addresses blocked for every device on this router.` : 'Off'} wide action={f.on ? <Action run={() => propose('filters', { enabled: false })}>Turn all off</Action> : undefined}>
      {f.missing.length > 0 && <div className="result warning" role="alert"><Status level="warning">Some lists did not load: {f.missing.join(', ')}</Status><p>Filters that need them are not blocking yet. Check that the router has internet.</p><div className="buttons"><Action done="Loading again. Give it a few minutes." run={() => api(`/fleet/${id}/reload`, 'POST')}>Try again</Action></div></div>}
      {[...new Set(o.filters.map((x) => x.group))].filter((g) => pro || g !== 'Bypass' || force).map((group) => <div key={group}><h3>{group === 'Bypass' ? 'Close the back door' : group}</h3><div className="toggles">{o.filters.filter((x) => x.group === group && (pro || SIMPLE.includes(x.id) || on.includes(x.id))).map((x) => <Toggle key={x.id} on={on.includes(x.id)} set={(v) => setOn(v ? [...on, x.id] : on.filter((y) => y !== x.id))} label={x.label} about={x.about} note={pro ? `List: ${x.source}` : undefined} />)}
        {group === 'Content' && <Toggle on={safe} set={setSafe} label="Safe search" about="Hides explicit results in Google, Bing, YouTube and others" />}{group === 'Bypass' && <Toggle on={force} set={setForce} label="Force all devices through these filters" about="Also covers devices that use their own DNS server" />}</div></div>)}
      <div className="buttons"><Action kind="primary" run={() => propose('filters', { categories: on, safeSearch: safe, force })}>Review change</Action></div>
      <p className="note">Blocking uses the open-source adblock package for OpenWrt, with lists by AdGuard, HaGeZi, OISD and others.</p></Card>
    <Card title="Block my own sites" sub="One per line. Everything below them is blocked too."><textarea aria-label="Sites to block" rows={5} value={sites} spellCheck={false} placeholder="example.com" onChange={(e) => setSites(e.target.value)} /><div className="buttons"><Action kind="primary" run={() => propose('block-sites', { sites })}>Review change</Action></div></Card>
    <Card title="Always allow" sub="For a site that a filter blocks by mistake. Takes effect at once."><textarea aria-label="Sites to allow" rows={5} value={allow ?? ''} disabled={allow === undefined} spellCheck={false} placeholder="example.com" onChange={(e) => setAllow(e.target.value)} /><div className="buttons"><Action kind="primary" done="Saved. Give it a minute." run={() => api(`/fleet/${id}/allowed`, 'PUT', { sites: allow })}>Save</Action></div></Card>
  </>;
}

export function ProtectPanel({ id, m, propose, reload }: PanelProps) {
  const [pw, setPw] = useState('');
  return <>
    <Card title="Firewall review" sub="Each result quotes the setting it is based on." wide><ul className="findings">{m.review.map((r) => <li key={r.id}><Status level={r.severity} /><div><b>{r.title}</b><p>{r.evidence}</p>{r.advice && <p className="advice">{r.advice}</p>}{r.fix && <Action run={() => propose(r.fix!.kind, r.fix!.params)}>{r.fix.label}</Action>}</div></li>)}</ul></Card>
    <Card title="Malicious address shield" sub={m.shield ? (m.shield.on && m.shield.status === 'processing' ? 'Loading lists' : m.shield.on ? `On. ${(m.shield.entries ?? 0).toLocaleString()} known attackers and malware servers blocked.` : 'Off') : 'Not installed on this router'}><p>Blocks traffic to and from known botnets, attackers and malware servers. Uses the open-source banIP package.</p><p className="note">A router cannot scan files for viruses: it has too little memory, and most traffic is encrypted. Keep Windows Security on for that.</p>
      {m.shield && <div className="buttons"><Action kind={m.shield.on ? '' : 'primary'} run={() => propose('shield', { enabled: !m.shield!.on })}>{m.shield.on ? 'Turn off' : 'Turn on'}</Action></div>}</Card>
    <Card title="Router password" sub={m.noPassword ? 'None yet. Set one now.' : 'Needed to manage this router.'} action={m.noPassword ? <Status level="critical" /> : undefined}><PasswordField label="New password" value={pw} set={setPw} placeholder="10 characters or more" /><p className="note">This takes effect at once and cannot be undone by the countdown.</p><div className="buttons"><Action kind="primary" done="Changed. The connection continues." run={async () => { await api(`/fleet/${id}/password`, 'POST', { password: pw }); await reload(); }}>Change password</Action></div></Card>
  </>;
}

export function ModePanel({ id, m, o, propose, pro }: PanelProps) {
  const [mode, setMode] = useState<string>(m.mode), [address, setAddress] = useState(m.lan), [gateway, setGateway] = useState('');
  const [radio, setRadio] = useState(m.radios.find((r) => r.band === '5g')?.section ?? m.radios[0]?.section ?? ''), r = m.radios.find((x) => x.section === radio);
  const [up, setUp] = useState({ ssid: '', key: '', encryption: 'psk2+ccmp', country: '' }), [found, setFound] = useState<{ ssid: string; bssid: string; channel: number; signal: number; wpa: number[] }[]>();
  const chosen = o.modes.find((x) => x.id === mode)!, wireless = mode === 'repeater' || mode === 'extender', blocked = (x: string) => (x === 'extender' && !m.relay) || ((x === 'extender' || x === 'repeater') && !m.radios.length);
  return <Card title="How this router works" sub={`Now: ${o.modes.find((x) => x.id === m.mode)?.label}`} wide>
    <div className="modes" role="radiogroup" aria-label="Operating mode">{o.modes.filter((x) => pro || x.id !== 'switch' || m.mode === 'switch').map((x) => <button key={x.id} role="radio" aria-checked={mode === x.id} disabled={blocked(x.id)} onClick={() => setMode(x.id)}><b>{x.label}{x.id === 'extender' && <small> experimental</small>}</b><span>{x.explain}</span></button>)}</div>
    <p className="note">Needs: {chosen.needs}.</p>
    <div className="form"><label className="field">This router's address<input value={address} onChange={(e) => setAddress(e.target.value)} /></label>{(mode === 'ap' || mode === 'switch') && <label className="field">Main router's address<input value={gateway} placeholder="Optional" onChange={(e) => setGateway(e.target.value)} /></label>}
      {wireless && <><label className="field">Radio that joins<select value={radio} onChange={(e) => { setRadio(e.target.value); setFound(undefined); }}>{m.radios.map((x) => <option key={x.section} value={x.section}>{bandName(x.band)}{x.channels.length ? `, channels ${x.channels[0]} to ${x.channels.at(-1)}` : ''}</option>)}</select></label><label className="field">Country code<input value={up.country || r?.country || ''} maxLength={2} placeholder="For example NL" onChange={(e) => setUp({ ...up, country: e.target.value.toUpperCase() })} /></label>
        <label className="field">Wi-Fi to join<input value={up.ssid} maxLength={32} onChange={(e) => setUp({ ...up, ssid: e.target.value })} /></label><Security o={o} value={up.encryption} set={(encryption) => setUp({ ...up, encryption })} label="Its security" keyOnly /><label className="field">Its password<input type="password" autoComplete="off" value={up.key} onChange={(e) => setUp({ ...up, key: e.target.value })} /></label></>}</div>
    {wireless && <><div className="buttons"><Action run={async () => setFound(await api(`/fleet/${id}/survey`, 'POST', { radio }))}>Look for networks</Action></div>{found && (found.length ? <ul className="rows">{found.slice(0, 15).map((n) => <li key={n.bssid}><b>{n.ssid}</b><span>{n.signal} dBm, channel {n.channel}</span><button onClick={() => setUp({ ...up, ssid: n.ssid, encryption: n.wpa.includes(3) ? (n.wpa.includes(2) ? 'sae-mixed' : 'sae') : n.wpa.includes(1) ? 'psk-mixed+ccmp' : 'psk2+ccmp' })}>Choose</button></li>)}</ul> : <p className="note">No networks found. Turn this radio on in the Wi-Fi tab first, or try another one.</p>)}</>}
    <div className="buttons"><Action kind="primary" run={() => propose('mode', { mode, address, gateway: wireless || mode === 'router' ? '' : gateway, ...(wireless ? { radio, ...up, country: up.country || r?.country } : {}) })}>Review change</Action></div>
    <p className="note">{o.unavailableModes.map(([a, b]) => `${a}: ${b}.`).join(' ')}</p></Card>;
}

export function VpnPanel({ m, propose }: PanelProps) {
  const [vpn, setVpn] = useState('');
  return <Card title="WireGuard VPN" sub={m.vpn ? (m.vpn.up ? 'Interface is up' : 'Set up, but not running') : 'Not set up'} wide>{m.vpn ? <div className="buttons"><Action run={() => propose('vpn', { enabled: false })}>Remove VPN</Action></div> : m.wireguard ? <><label className="field">Paste the WireGuard file from your VPN provider<textarea rows={8} value={vpn} spellCheck={false} onChange={(e) => setVpn(e.target.value)} placeholder={'[Interface]\n...\n[Peer]\n...'} /></label><div className="buttons"><Action kind="primary" run={async () => { await propose('vpn', { config: vpn }); setVpn(''); }}>Review change</Action></div></> : <p className="note">WireGuard is not on this router. The OpenWrt that this app installs includes it.</p>}</Card>;
}
