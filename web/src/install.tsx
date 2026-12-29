import { useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { api } from './api.ts';
import type { Fleet } from './journey.ts';
import { Action, Card, Status, type PageProps } from './ui.tsx';

/** Installing firmware on the R8000. `stock` is the way back and is reached from Help. */
export function InstallStep({ s, reload, f, go, stock }: PageProps & { f: Fleet; stock?: boolean }) {
  const fw = s.firmware, job = fw.job?.model ? undefined : fw.job, kind = stock ? 'stock' : 'openwrt', name = stock ? 'Netgear\'s own firmware' : 'OpenWrt';
  const [power, setPower] = useState(false), [confirm, setConfirm] = useState('');
  const checks = fw.checks.filter((c) => c.recovery || !stock), files = checks.find((c) => c.id === 'files')?.ok, ready = checks.every((c) => c.ok), running = job?.phase === 'approve' || job?.phase === 'running';
  if (!fw.possible) return <Card title={`Install ${name}`} wide><p>This step works from a Windows or Linux computer only. Everything after it works here too.</p></Card>;
  if (job?.phase === 'done') return <Card title="Installed" sub="Now restart the router." wide><ol className="numbered"><li>Switch the router off, wait 10 seconds, and switch it on.</li><li>Wait 5 minutes. A blinking power light is normal the first time.</li><li>Press Continue.</li></ol><Action kind="primary" run={async () => { await api('/firmware/finish', 'POST'); await reload(); if (!stock) await api(`/fleet/${f.id}/inspect`, 'POST').catch(() => { throw new Error('It is not answering yet. Give it a few more minutes, then try again.'); }); await reload(); go(`routers/${f.id}`); }}>Continue</Action></Card>;
  if (running) return <Card title={`Installing ${name}`} sub={job!.message} wide><ol className="numbered"><li>Switch the router <b>off</b>.</li><li>In the separate window, press Enter.</li><li>When it says "Waiting for Ethernet connection", switch the router <b>on</b>. That message means the cable, not the internet.</li><li>Wait until it says Finished. Do not touch the power or the cable.</li></ol></Card>;
  return <>
    {job?.phase === 'failed' && <div className="result warning" role="alert"><Status level="warning">Not finished</Status><p>{job.message}</p><p>Switch the router off and try again. If it still gets no response, hold Reset while you switch it on, and let go after 10 seconds.</p></div>}
    <Card title={`Install ${name}`} sub={stock ? 'Brings back the original, also when the router no longer starts properly.' : 'Free, safer firmware. Afterwards you control everything from this app. No Netgear login needed.'} wide>
      {!files ? <><p>{fw.ready.openwrt && fw.ready.tool ? 'One file is missing: Netgear\'s own firmware, kept as your way back. It comes straight from Netgear.' : 'The app gets everything ready and checks each file. Nothing is sent to the router.'}</p><Action kind="primary" run={async () => { await api('/firmware/prepare', 'POST'); await reload(); }}>Get it ready</Action>{fw.busy && <p role="status">{fw.busy}…</p>}</>
        : <><ul className="tasks">{checks.map((c) => <li key={c.id}>{c.ok ? <Check size={17} className="good" aria-label="Done" /> : <Circle size={17} aria-label="Not done" />}<div><b>{c.label}</b>{!c.ok && <p className="note">{c.help} {c.id === 'npcap' && <a href="https://npcap.com/#download" target="_blank" rel="noreferrer">Open npcap.com</a>}</p>}</div></li>)}</ul>
          {ready && <><ul className="warnings"><li>All current settings on the router are erased.</li><li>There is always a small risk that a router stops working. The way back is ready.</li><li>Do not switch anything off while it installs.</li></ul>
            <label className="check"><input type="checkbox" checked={power} onChange={(e) => setPower(e.target.checked)} />The cable is in port 1, and the router uses its own power adapter</label><label className="field pick">Type INSTALL R8000 to confirm<input value={confirm} spellCheck={false} onChange={(e) => setConfirm(e.target.value)} /></label>
            <div className="buttons">{power && confirm === 'INSTALL R8000' ? <Action kind="danger" run={async () => { await api('/firmware/flash', 'POST', { kind, confirm }); setConfirm(''); await reload(); }}>Install</Action> : <button disabled>Install</button>}</div></>}</>}</Card></>;
}
