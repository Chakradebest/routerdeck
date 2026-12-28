import { millis } from './api.ts';
import { LineChart } from './charts.tsx';
import { currentStep, nextStep } from './journey.ts';
import { KindIcon } from './routers.tsx';
import { latency, useHistory } from './network.tsx';
import { Card, Stat, Status, type PageProps } from './ui.tsx';

export function HomePage({ s, go, pro }: PageProps) {
  const h = useHistory(1, s.now), net = s.stability.internet, next = nextStep(s), last = h?.internet.at(-1);
  const online = last === undefined || last.ms !== null, headline = !s.network && !s.networkError ? 'Looking at your network…' : !s.network ? 'Not connected' : !online ? 'The internet is not answering' : net.verdict === 'poor' || net.verdict === 'unstable' ? 'Online, but unsteady' : 'You are online';
  const word = { excellent: 'Excellent', good: 'Good', unstable: 'Unsteady', poor: 'Poor', 'no data': 'Measuring' }[net.verdict];
  return <>
    <div className="hero"><div><h1>{headline}</h1><p>{s.wifi?.ssid ? `On ${s.wifi.ssid}. ` : ''}Your main router is protected: this app never changes it.</p></div></div>
    <section className={`next ${next.level}`} aria-label="Next step"><div><span className="muted">{next.level === 'good' ? 'All done' : 'Next step'}</span><h2>{next.title}</h2><p>{next.text}</p></div><button className="primary big" onClick={() => go(next.to)}>{next.button}</button></section>
    <div className="stats"><button onClick={() => go('network/speed')}><Stat label="Internet" value={word} note={pro ? `${millis(net.avgMs)}, ${net.lossPct.toFixed(1)}% lost` : net.verdict === 'no data' ? 'Give it a minute' : 'In the last hour'} /></button>
      <button onClick={() => go('network/wifi')}><Stat label="Wi-Fi signal" value={s.wifi?.signalPct === undefined ? 'Not on Wi-Fi' : `${s.wifi.signalPct}%`} note={pro && s.wifi?.band ? `${s.wifi.band}, channel ${s.wifi.channel}` : s.wifi?.signalPct === undefined ? '' : s.wifi.signalPct > 60 ? 'Strong' : s.wifi.signalPct > 35 ? 'Fair' : 'Weak'} /></button>
      <button onClick={() => go('network/devices')}><Stat label="Devices" value={s.devices.filter((d) => d.online).length} note="Seen in the last 10 minutes" /></button>
      <button onClick={() => go('network/checkup')}><Stat label="Checkup" value={s.findings.filter((f) => f.severity === 'critical' || f.severity === 'warning').length || 'Fine'} note={s.findings.some((f) => f.severity === 'critical' || f.severity === 'warning') ? 'to look at' : 'Nothing to worry about'} /></button></div>
    {pro && <Card title="Internet delay, last hour" sub="Red marks are lost replies." wide><LineChart label="Internet delay over the last hour" series={latency('Internet', h?.internet)} format={(n) => millis(n)} /></Card>}
    {s.fleet.length > 0 && <Card title="My equipment" wide action={<button onClick={() => go('routers')}>See all</button>}><ul className="rows">{s.fleet.map((f) => <li key={f.id}><KindIcon kind={f.kind} size={18} /><button className="link plain" onClick={() => go(`routers/${f.id}`)}>{f.name}</button><span>{f.managed ? <Status level="good">Connected</Status> : currentStep(f) ? `Next: ${currentStep(f)!.title.toLowerCase()}` : 'All set'}</span></li>)}</ul></Card>}
    {s.notices.some((n) => !n.read) && <Card title="New" wide action={<button onClick={() => go('settings/news')}>All news</button>}><ul className="rows">{s.notices.filter((n) => !n.read).slice(0, 4).map((n) => <li key={n.id}><b>{n.title}</b><span>{n.detail}</span></li>)}</ul></Card>}
  </>;
}
