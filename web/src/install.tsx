import { useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { api } from './api.ts';
import type { PageProps } from './pages.tsx';
import { Action, Card, Status } from './ui.tsx';

export function InstallPage({ s, reload, go }: PageProps) {
  const f = s.firmware, job = f.job;
  const [kind, setKind] = useState<'openwrt' | 'stock'>('openwrt'), [power, setPower] = useState(false), [confirm, setConfirm] = useState('');
  const checks = f.checks.filter((c) => c.recovery || kind === 'openwrt'), ready = checks.every((c) => c.ok), running = job && (job.phase === 'approve' || job.phase === 'running');
  return <>
    <div className="banner"><Status level="warning">Installing firmware can make a router unusable. Only the Netgear R8000 is offered here, because its files and way back were checked.</Status></div>
    {job && <div className={`result ${job.phase === 'done' ? 'good' : job.phase === 'failed' ? 'warning' : 'busy'}`} role="status"><b>{job.phase === 'done' ? 'Firmware accepted' : job.phase === 'failed' ? 'Not finished' : 'Installing'}</b><p>{job.message}</p>
      {running && <ol><li>Switch the router <b>off</b>.</li><li>In the separate window, press Enter.</li><li>When it says "Waiting for Ethernet connection", switch the router <b>on</b>.</li><li>Wait. Do not touch the power or the cable.</li></ol>}
      {job.phase === 'done' && <><p>Wait 5 minutes for the first start. If the router has not restarted by then, switch it off and on once. {job.kind === 'openwrt' ? 'OpenWrt starts at 192.168.1.1 with no password and with Wi-Fi off.' : 'Netgear\'s firmware starts at 192.168.1.1.'}</p><div className="buttons"><Action kind="primary" run={async () => { const k = job.kind; await api('/firmware/finish', 'POST'); await reload(); go(k === 'openwrt' ? 'controls' : 'fleet'); }}>Continue</Action></div></>}</div>}
    <Card title="1. Prepare the files" sub="Downloads and checks everything. Nothing is sent to your router." wide action={<Action kind={f.ready.openwrt && f.ready.stock && f.ready.tool ? '' : 'primary'} run={async () => { await api('/firmware/prepare', 'POST'); await reload(); }}>Prepare files</Action>}>
      <ul className="rows">{([['openwrt', `OpenWrt ${f.version} for the R8000`, 'Built by OpenWrt with ad blocking, protection, VPN and repeater add-ons inside'], ['stock', 'Netgear firmware 1.0.5.88', 'Your way back'], ['tool', 'nmrpflash 0.9.28', 'Open-source tool that uses Netgear\'s own recovery method']] as const).map(([k, a, b]) => <li key={k}>{f.ready[k] ? <Check size={18} className="good" aria-label="Ready" /> : <Circle size={18} aria-label="Not ready" />}<b>{a}</b><span>{b}</span></li>)}</ul>
      {f.busy && <p role="status">{f.busy}…</p>}{f.error && <p className="msg bad">{f.error}</p>}</Card>
    <Card title="2. Choose what to install" wide><div className="modes" role="radiogroup" aria-label="Firmware"><button role="radio" aria-checked={kind === 'openwrt'} onClick={() => setKind('openwrt')}><b>OpenWrt</b><span>Replaces Netgear's firmware. RouterDeck can then manage the router.</span></button><button role="radio" aria-checked={kind === 'stock'} onClick={() => setKind('stock')}><b>Netgear's own firmware</b><span>Goes back to the original, also when the router no longer starts properly.</span></button></div></Card>
    <Card title="3. Checks" sub="All must be ticked." wide><ul className="tasks">{checks.map((c) => <li key={c.id}>{c.ok ? <Check size={17} className="good" aria-label="Done" /> : <Circle size={17} aria-label="Not done" />}<div><b>{c.label}</b>{!c.ok && <p className="note">{c.help} {c.id === 'npcap' && <a href="https://npcap.com/#download" target="_blank" rel="noreferrer">npcap.com</a>}</p>}</div></li>)}</ul></Card>
    <Card title="4. Install" sub="No Netgear login is needed." wide><ul className="warnings"><li>All Netgear settings are erased. Export them first if you want to keep them.</li><li>Power loss while writing can damage the router. Do not do this during a storm or on a loose plug.</li><li>Windows asks for permission, because the tool talks to the network port directly.</li></ul>
      <label className="check"><input type="checkbox" checked={power} onChange={(e) => setPower(e.target.checked)} />The cable is in LAN port 1, and the power supply is the router's own</label>
      <label className="field pick">Type INSTALL R8000<input value={confirm} spellCheck={false} onChange={(e) => setConfirm(e.target.value)} /></label>
      <div className="buttons">{ready && power && confirm === 'INSTALL R8000' && !running ? <Action kind="danger" run={async () => { await api('/firmware/flash', 'POST', { kind, confirm }); setConfirm(''); await reload(); }}>Install {kind === 'openwrt' ? 'OpenWrt' : 'Netgear firmware'}</Action> : <button disabled>Install</button>}</div></Card>
    <Card title="If it fails" wide><ul className="warnings"><li><b>"No response":</b> switch the router off, start again, and switch it on only when the window says it is waiting.</li><li><b>Still nothing:</b> hold Reset while you switch the router on, and release it after 10 seconds.</li><li><b>The router does not start afterwards:</b> choose Netgear's own firmware above and repeat. This works as long as its boot program is intact.</li></ul></Card>
  </>;
}
