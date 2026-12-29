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

/** Turns the router into an access point: another address, no DHCP, and a cable to the main router. */
function ExtendCard({ s, m, send }: { s: PageProps['s']; m: View; send: Send }) {
  const main = s.network?.gateway ?? '', net = main.split('.').slice(0, 3).join('.'), taken = new Set(s.devices.map((d) => d.ip)), free = main && !m.ip.startsWith(`${net}.`) ? [250, 249, 248, 247, 246].map((n) => `${net}.${n}`).find((ip) => !taken.has(ip)) ?? '' : '';
  const [ip, setIp] = useState(free), [ok, setOk] = useState(false);
  const [open, setOpen] = useState(false);
  if (!open) return <Card title="Use it as an extender" sub="Your choice. As it is now, it makes its own separate network."><p>By cable from your main router, it can carry your home network further instead.</p><button onClick={() => setOpen(true)}>Show how</button></Card>;
  return <Card title="Use it as an extender" sub="Works by cable from your main router. Set up its Wi-Fi first." wide>
    <label className="field pick">A free address on your home network<input value={ip} className="mono" placeholder="For example 192.168.1.250" onChange={(e) => setIp(e.target.value.trim())} /><small>The first three numbers must be the same as your main router's address.{main && ` This computer is behind ${main}. If that is a phone or another computer, use your main router's numbers instead.`} Best is one that your main router does not give out itself. The app checks whether something answers there.</small></label>
    <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />Its Wi-Fi has a password, and I can run a cable from my main router to it</label>
    <p><b>Its address changes from {m.ip} to {ip || 'the new one'}.</b> The old one stops working. That is normal.</p>
    <div className="buttons"><button onClick={() => setOpen(false)}>Cancel</button>{ok && ip ? <Action kind="primary" run={() => send({ kind: 'extend', ip })}>Make it an extender</Action> : <button disabled>Make it an extender</button>}</div>
    <p className="note">It gets this address and stops giving out addresses itself. To go back, hold its Reset button for 10 seconds, which erases its settings.</p></Card>;
}

/** Everything this app can change on a router that keeps its Linksys firmware. */
export function LinksysControls({ s, f, reload, go }: PageProps & { f: Fleet }) {
  const m = f.linksys!, [said, setSaid] = useState(''), [pw, setPw] = useState(''), [ask, setAsk] = useState(false);
  const send: Send = async (change) => { setSaid(''); try { const { message } = await api<{ message: string }>(`/fleet/${f.id}/linksys`, 'POST', change); if ((change as { kind: string }).kind === 'extend') sessionStorage.setItem(`said:${f.id}`, message); else setSaid(message); } finally { await reload(); } };
  return <>
    {m.error && <div className="banner bad" role="alert"><p>{m.error}</p><Action run={() => send({ kind: 'refresh' })}>Refresh</Action></div>}
    {said && <div className="result good" role="status"><Status level="good">{said}</Status></div>}
    <div className="stats wide">{m.internet && <Stat label="Internet" value={m.internet === 'Connected' ? 'Connected' : 'Not connected'} note={m.address || 'No cable from your main router'} />}<Stat label="Address" value={m.lan || m.ip} note={m.dhcp ? 'Gives addresses to devices' : 'Does not give addresses'} /><Stat label="Devices" value={m.devices.length} note="Known to this router" /><Stat label="Firmware" value={m.firmware} note={m.hardware ? `${m.model}, version ${m.hardware}` : m.model} /></div>
    {m.undo && <Card title="Changed your mind?" sub={`Last change: ${m.undo.title}, ${when(m.undo.at)}`} wide><p>The earlier settings are kept until you close RouterDeck.</p><div className="buttons"><Action run={() => send({ kind: 'restore' })}>Put them back</Action></div></Card>}
    <p className="note">Saving takes up to a minute, because the router restarts its Wi-Fi. If you use its Wi-Fi yourself, you have to join it again. This firmware does not undo a change by itself.</p>
    <div className="grid two">
      {m.radios.map((r) => <WifiCard key={`${r.id}${r.on}${r.ssid}${r.security}${r.channel}`} r={r} send={send} />)}
      {m.guest && <GuestCard key={`${m.guest.on}${m.guest.ssid}`} g={m.guest} send={send} />}
      <Card title="Router password" sub="Protects these settings. Not your Wi-Fi password."><PasswordField label="New router password" value={pw} set={setPw} placeholder="10 characters or more" /><div className="buttons"><Action done="Changed" run={async () => { await api(`/fleet/${f.id}/password`, 'POST', { password: pw }); setPw(''); await reload(); }}>Change it</Action></div></Card>
      {m.extend && <ExtendCard s={s} m={m} send={send} />}
      <Card title="Devices on this router">{m.devices.length ? <ul className="rows">{m.devices.map((d) => <li key={d.mac + d.ip}><b>{d.name || d.mac}</b><span>{d.ip || d.mac}</span></li>)}</ul> : <p className="empty">None right now.</p>}</Card>
      <Card title="More"><div className="buttons">{ask ? <><Action kind="danger" run={async () => { await send({ kind: 'restart' }); setAsk(false); }}>Yes, restart it</Action><button onClick={() => setAsk(false)}>Cancel</button></> : <button onClick={() => setAsk(true)}>Restart the router</button>}<a className="button" href={`http://${m.ip}`} target="_blank" rel="noreferrer">Open the Linksys page</a><button onClick={() => go(`routers/${f.id}/use`)}>Guides</button></div><p className="note">Internet type, parental controls and updates are still on the Linksys page.</p></Card>
    </div>
  </>;
}
