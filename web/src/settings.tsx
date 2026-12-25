import { Download, ShieldCheck } from 'lucide-react';
import { api, when, type Prefs } from './api.ts';
import { colorsOf, hex, THEMES } from './themes.ts';
import { Action, Card, Segments, Status, type PageProps } from './ui.tsx';

export const ICONS = ['signature', 'glass', 'onyx', 'dots', 'paper', 'blueprint', 'lighthouse', 'ghost'] as const;
const PLACES = [['look', 'Look'], ['app', 'App'], ['news', 'News'], ['about', 'About']] as const;
export function SettingsPage({ s, reload, sub, go, pro, dark }: PageProps & { dark: boolean }) {
  const p = s.prefs, set = async (x: Partial<Prefs>) => { await api('/prefs', 'PUT', x); await reload(); }, at = sub || 'look';
  return <>
    <Segments label="Settings" value={at} items={PLACES} set={(v) => go(`settings/${v}`)} />
    {at === 'look' && <>
      <Card title="How much do you want to see?" wide><div className="modes" role="radiogroup" aria-label="Level">{([['simple', 'Simple', 'The essentials, in plain words.'], ['pro', 'Pro', 'Channels, addresses, charts, tests, VPN and exact changes.']] as const).map(([id, a, b]) => <button key={id} role="radio" aria-checked={p.level === id} onClick={() => void set({ level: id })}><b>{a}</b><span>{b}</span></button>)}</div></Card>
      <Card title="Theme" wide action={<Segments label="Light or dark" value={p.mode} items={[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]} set={(mode) => void set({ mode })} />}>
        {[...new Set(THEMES.map((t) => t.group))].map((g) => <div key={g}><h3>{g}</h3><div className="themes">{THEMES.filter((t) => t.group === g).map((t) => { const c = colorsOf(t, t.darkOnly || dark ? 'dark' : 'light'), k = (n: string) => hex(c[n]!); return <button key={t.id} aria-pressed={p.theme === t.id} onClick={() => void set({ theme: t.id })}><span className="swatch" style={{ background: k('canvas') }} aria-hidden><i style={{ background: k('surface') }}><u style={{ background: k('text') }} /><u style={{ background: k('text-2') }} /><s style={{ background: k('primary') }} /></i></span>{t.name}</button>; })}</div></div>)}</Card>
      <Card title="App icon" wide><div className="icons">{ICONS.map((i) => <button key={i} aria-pressed={p.icon === i} aria-label={i} onClick={() => void set({ icon: i })}><img src={`/icons/${i}.svg`} alt="" width={64} height={64} /></button>)}</div><p className="note">Changes the icon of the open window. The desktop shortcut keeps the first one.</p></Card></>}
    {at === 'app' && <>
      <Card title="In the background" wide><label className="toggle"><input type="checkbox" role="switch" checked={p.background} onChange={(e) => void set({ background: e.target.checked })} /><span><b>Keep watching when I close the window</b><small>Announces new devices and outages. The app stays next to the clock.</small></span></label>
        {s.system !== 'linux' && <label className="toggle"><input type="checkbox" role="switch" checked={p.startup} onChange={(e) => void set({ startup: e.target.checked })} /><span><b>Start with my computer</b><small>Starts quietly, without a window.</small></span></label>}<div className="buttons"><Action run={() => api('/shutdown', 'POST')}>Quit RouterDeck</Action></div></Card>
      <Card title="Reports" sub="A summary of your network as a text file." wide><div className="buttons"><a className="button" href="/api/report?redact=1" download><ShieldCheck size={15} aria-hidden />Safe to share</a><a className="button" href="/api/report" download><Download size={15} aria-hidden />Full, for myself</a></div></Card>
      <Card title="Protected routers" sub="The app refuses to open or change these." wide><ul className="rows">{s.protectedMacs.map((m) => <li key={m}><ShieldCheck size={18} aria-hidden /><b className="mono">{m}</b><span>{m === s.network?.gatewayMac ? 'Your main router' : ''}</span></li>)}</ul></Card>
      {pro && <Card title="Activity" wide><ul className="rows">{s.audit.slice(0, 20).map((a) => <li key={a.ts + a.action}><b>{a.action}</b><span>{a.detail} {when(a.ts)}</span></li>)}</ul></Card>}</>}
    {at === 'news' && <Card title="News" wide action={<Action run={async () => { await api('/notices/read', 'POST'); await reload(); }}>Mark all read</Action>}>{s.notices.length ? <ul className="findings">{s.notices.map((n) => <li key={n.id} className={n.read ? 'read' : ''}><Status level={n.severity as 'info'} /><div><b>{n.title}</b><p>{n.detail}</p><p>{when(n.ts)}</p></div></li>)}</ul> : <p className="empty">Nothing yet. New devices and outages appear here.</p>}</Card>}
    {at === 'about' && <Card title="RouterDeck" sub="Works on this computer only. Nothing about your network is sent anywhere." wide><p>Built with OpenWrt, adblock and banIP by Dirk Brenken, nmrpflash, blocklists by AdGuard, HaGeZi, OISD and others, and the EFF word list (CC BY 3.0 US). Router list: OpenWrt Table of Hardware (CC BY-SA 4.0) and FreshTomato, {s.catalog.date}. Each keeps its own licence.</p><p className="note">Not made or approved by Netgear, Linksys, Cisco or other brands named here. Accounts and access from outside your home are planned for version 3.</p><a href="https://github.com/Chakradebest/routerdeck" target="_blank" rel="noreferrer">Project page</a></Card>}
  </>;
}
