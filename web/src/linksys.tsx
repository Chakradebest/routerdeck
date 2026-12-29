import { useState } from 'react';
import { api, when } from './api.ts';
import type { Fleet } from './journey.ts';
import { PasswordField, Toggle } from './router-panels.tsx';
import { Action, Card, Stat, Status, type PageProps } from './ui.tsx';

type View = NonNullable<Fleet['linksys']>;
type Send = (change: object) => Promise<void>;
const band = (b: string) => b.replace(/(\d)\s*GHz/i, '$1 GHz');

function WifiCard({ r, send }: { r: View['radios'][number]; send: Send }) {
  const [v, setV] = useState({ on: r.on, ssid: r.ssid, security: r.security, channel: r.channel, password: '' });
  return <Card title={`Wi-Fi ${band(r.band)}`} sub={r.on ? `On air as ${r.ssid}` : 'Off'}><div className="form">
    <Toggle on={v.on} set={(on) => setV({ ...v, on })} label="Switched on" about="Devices can see and join it." />
    {v.on && <><label className="field">Name<input value={v.ssid} maxLength={32} onChange={(e) => setV({ ...v, ssid: e.target.value })} /></label>
      <label className="field">Security<select value={v.security} onChange={(e) => setV({ ...v, security: e.target.value })}>{r.choices.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      <label className="field">Channel<select value={v.channel} onChange={(e) => setV({ ...v, channel: Number(e.target.value) })}><option value={0}>Automatic</option>{[...new Set([...r.channels, ...(r.channel ? [r.channel] : [])])].map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <PasswordField label="New Wi-Fi password" value={v.password} set={(password) => setV({ ...v, password })} placeholder={r.hasKey ? 'Leave empty to keep the current one' : '12 characters or more'} /></>}</div>
    <div className="buttons"><Action kind="primary" run={async () => { await send({ kind: 'wifi', radio: r.id, ...v }); setV({ ...v, password: '' }); }}>Save</Action></div></Card>;
}
function GuestCard({ g, send }: { g: NonNullable<View['guest']>; send: Send }) {
  const [v, setV] = useState({ on: g.on, ssid: g.ssid, password: '' });
  return <Card title="Guest network" sub="Visitors get internet, without access to your devices."><div className="form">
    <Toggle on={v.on} set={(on) => setV({ ...v, on })} label="Switched on" about={g.encrypted ? 'A separate Wi-Fi with its own password.' : 'On this model it is an open network with a password page. What guests do on it is not encrypted.'} />
    {v.on && <><label className="field">Name<input value={v.ssid} maxLength={32} onChange={(e) => setV({ ...v, ssid: e.target.value })} /></label>
      {g.encrypted ? <PasswordField label="Guest password" value={v.password} set={(password) => setV({ ...v, password })} placeholder="Leave empty to keep the current one" /> : <label className="field">Guest password<input value={v.password} autoComplete="off" maxLength={32} placeholder="Leave empty to keep the current one" onChange={(e) => setV({ ...v, password: e.target.value })} /><small>4 to 32 letters and digits.</small></label>}</>}</div>
    <div className="buttons"><Action kind="primary" run={async () => { await send({ kind: 'guest', ...v }); setV({ ...v, password: '' }); }}>Save</Action></div></Card>;
}

/** Everything this app can change on a router that keeps its Linksys firmware. */
export function LinksysControls({ f, reload, go }: PageProps & { f: Fleet }) {
  const m = f.linksys!, [said, setSaid] = useState(''), [pw, setPw] = useState(''), [ask, setAsk] = useState(false);
  const send: Send = async (change) => { setSaid(''); try { setSaid((await api<{ message: string }>(`/fleet/${f.id}/linksys`, 'POST', change)).message); } finally { await reload(); } };
  return <>
    {m.error && <div className="banner bad" role="alert"><p>{m.error}</p><Action run={() => send({ kind: 'refresh' })}>Refresh</Action></div>}
    {said && <div className="result good" role="status"><Status level="good">{said}</Status></div>}
    <div className="stats wide"><Stat label="Internet" value={m.internet === 'Connected' ? 'Connected' : m.internet ? 'Not connected' : 'Unknown'} note={m.address || 'No cable from your main router'} /><Stat label="Address" value={m.lan || m.ip} note={m.dhcp ? 'Gives addresses to devices' : 'Does not give addresses'} /><Stat label="Devices" value={m.devices.length} note="Known to this router" /><Stat label="Firmware" value={m.firmware} note={`${m.model}, version ${m.hardware}`} /></div>
    {m.undo && <Card title="Changed your mind?" sub={`Last change: ${m.undo.title}, ${when(m.undo.at)}`} wide><p>The earlier settings are kept until you close RouterDeck.</p><div className="buttons"><Action run={() => send({ kind: 'restore' })}>Put them back</Action></div></Card>}
    <p className="note">Saving takes up to a minute, because the router restarts its Wi-Fi. If you use its Wi-Fi yourself, you have to join it again. This firmware does not undo a change by itself.</p>
    <div className="grid two">
      {m.radios.map((r) => <WifiCard key={`${r.id}${r.on}${r.ssid}${r.security}${r.channel}`} r={r} send={send} />)}
      {m.guest && <GuestCard key={`${m.guest.on}${m.guest.ssid}`} g={m.guest} send={send} />}
      <Card title="Router password" sub="Protects these settings. Not your Wi-Fi password."><PasswordField label="New router password" value={pw} set={setPw} placeholder="10 characters or more" /><div className="buttons"><Action done="Changed" run={async () => { await api(`/fleet/${f.id}/password`, 'POST', { password: pw }); setPw(''); await reload(); }}>Change it</Action></div></Card>
      <Card title="Devices on this router">{m.devices.length ? <ul className="rows">{m.devices.map((d) => <li key={d.mac + d.ip}><b>{d.name || d.mac}</b><span>{d.ip}</span></li>)}</ul> : <p className="empty">None right now.</p>}</Card>
      <Card title="More"><div className="buttons">{ask ? <><Action kind="danger" run={async () => { await send({ kind: 'restart' }); setAsk(false); }}>Yes, restart it</Action><button onClick={() => setAsk(false)}>Cancel</button></> : <button onClick={() => setAsk(true)}>Restart the router</button>}<a className="button" href={`http://${m.ip}`} target="_blank" rel="noreferrer">Open the Linksys page</a><button onClick={() => go(`routers/${f.id}/use`)}>Guides</button></div><p className="note">Internet type, parental controls and updates are still on the Linksys page.</p></Card>
    </div>
  </>;
}
