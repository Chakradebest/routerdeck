import { useEffect, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { api, type AppState } from './api.ts';
import { Action, Card, Status, type PageProps } from './ui.tsx';

type How = 'auto' | 'page' | 'special';
interface Hit { id?: string; name: string; note: string; how?: How; noWifi?: boolean }
interface Files { id: string; name: string; how: How; wifi: 'good' | 'broken' | 'unknown'; version: string; page: string; wiki: string; special: number; images: { name: string; size: number; use: 'first' | 'upgrade' }[] }
type Seen = { found: true; ip: string; said: string; openwrt: boolean; match: boolean } | { found: false; reason: string };
const link = (to: string, text: string) => <a href={to} target="_blank" rel="noreferrer">{text} <ExternalLink size={13} aria-hidden /></a>;
const BADGE: Record<How, ['good' | 'info' | 'warning', string]> = { auto: ['good', 'Automatic'], page: ['info', 'Guided'], special: ['warning', 'For experts'] };

/** One place for every model: installs what it can, guides where the router's own page does it, and says plainly when to leave it. */
export function FirmwareFinder({ s, reload, go }: PageProps) {
  const [q, setQ] = useState(''), [hits, setHits] = useState<Hit[]>([]), [files, setFiles] = useState<Files>();
  useEffect(() => { let live = true; const t = setTimeout(() => void api<Hit[]>(`/models?q=${encodeURIComponent(q)}`).then((h) => { if (live) setHits(h); }).catch(() => undefined), 200); return () => { live = false; clearTimeout(t); }; }, [q]);
  const job = s.firmware.job, mine = job?.model !== undefined;
  // An installation that is under way stays on screen, also after leaving this page.
  useEffect(() => { if (mine && files?.id !== job!.model) void api<Files>(`/models/${encodeURIComponent(job!.model!)}`).then(setFiles).catch(() => undefined); }, [mine, job?.model]);
  // The R8000 has its own steps, with add-ons built in and a checked way back.
  const choose = async (id: string) => {
    if (id !== 'netgear_r8000') return setFiles(await api<Files>(`/models/${encodeURIComponent(id)}`));
    const have = s.fleet.find((f) => f.model === 'r8000')?.id ?? (await api<{ id: string }>('/fleet', 'POST', { model: 'r8000' })).id; await reload(); go(`routers/${have}`);
  };
  return <Card title="Install OpenWrt on a router" sub={`${s.catalog.files.toLocaleString()} models. The app finds the exact file, checks it, and installs it or shows you how.`} wide>
    {!files ? <><label className="search"><Search size={17} aria-hidden /><input type="search" value={q} placeholder="For example Netgear R6220, RE305 or EA7500" aria-label="Search firmware" onChange={(e) => setQ(e.target.value)} /></label>
      <ul className="rows hits">{hits.map((h) => <li key={h.id ?? h.name}><div><b>{h.name}</b><small>{h.note}</small></div>{!h.id ? <Status level="info">Own firmware only</Status> : h.noWifi ? <Status level="warning">Loses Wi-Fi</Status> : <Status level={BADGE[h.how!][0]}>{BADGE[h.how!][1]}</Status>}{h.id && <Action run={() => choose(h.id!)}>Choose</Action>}</li>)}</ul>
      {q.length > 1 && hits.length === 0 && <p className="note">Not found. Check the name on the label. If it is right, OpenWrt has no files for it.</p>}</>
      : <Install key={files.id} files={files} s={s} reload={reload} go={go} close={() => setFiles(undefined)} />}
  </Card>;
}

function Install({ files, s, reload, go, close }: { files: Files; s: AppState; reload: () => Promise<void>; go: (to: string) => void; close: () => void }) {
  const [sure, setSure] = useState(false), [lose, setLose] = useState(false), [seen, setSeen] = useState<Seen>(), [saved, setSaved] = useState(''), [word, setWord] = useState('');
  const url = `/models/${encodeURIComponent(files.id)}`, first = files.images.find((i) => i.use === 'first'), fw = s.firmware, job = fw.job?.model === files.id ? fw.job : undefined, auto = files.how === 'auto' && fw.possible && first !== undefined;
  const look = async () => { const r = await api<Seen>(`${url}/check`, 'POST', {}); await reload(); setSeen(r); return r; };
  const done = async () => {
    const r = await look();
    if (!r.found || !r.openwrt) throw new Error('OpenWrt does not answer yet. Wait two more minutes, then try again.');
    const f = await api<{ found: boolean; existing?: string }>('/discover', 'POST'), id = f.existing ?? (await api<{ id: string }>('/fleet', 'POST', { model: 'other' })).id;
    await api(`/fleet/${id}`, 'PUT', { revision: '', ip: r.ip, notes: files.name, spare: true, ready: false }); await api(`/fleet/${id}/inspect`, 'POST');
    if (job) await api('/firmware/finish', 'POST');
    await reload(); go(`routers/${id}`);
  };
  const top = <p><b>{files.name}</b>, OpenWrt {files.version} {!job && <button onClick={close}>Choose another</button>}</p>;
  if (job?.phase === 'approve' || job?.phase === 'running') return <>{top}<p role="status"><b>{job.message}</b></p><ol className="numbered"><li>Switch the router <b>off</b>.</li><li>In the separate window, press Enter.</li><li>When it says "Waiting for Ethernet connection", switch the router <b>on</b>. That message means the cable, not the internet.</li><li>Wait until it says Finished. Do not touch the power or the cable.</li></ol></>;
  if (job?.phase === 'done') return <>{top}<Status level="good">Sent to the router</Status><ol className="numbered"><li>Wait 5 minutes. A blinking light is normal the first time.</li><li>If it has not restarted by then, switch it off and on once.</li></ol><Action kind="primary" run={done}>Continue</Action></>;
  return <>{top}
    {job?.phase === 'failed' && <div className="result warning" role="alert"><Status level="warning">Not finished</Status><p>{job.message}</p><p>Switch the router off and try again. If it gets no response, hold Reset while you switch it on, and let go after 10 seconds.</p></div>}
    {files.wifi === 'broken' && <div className="result warning" role="alert"><Status level="warning">You would lose Wi-Fi</Status><p>OpenWrt runs on this model, but its Wi-Fi does not fully work. Keep the original firmware if you want to use its Wi-Fi.</p><label className="check"><input type="checkbox" checked={lose} onChange={(e) => setLose(e.target.checked)} />I only need its network ports</label></div>}
    {files.wifi === 'unknown' && <p className="note">Whether its Wi-Fi works is not recorded here. Read that on the device page first.</p>}
    {(files.wifi !== 'broken' || lose) && <>
      <ul className="warnings"><li>The model <b>and version</b> on the label must be exactly this. A file for another version can break the router for good.{auto && !/ v\d/i.test(files.name.replace(/ v1$/, '')) && <> If the label says <b>V2</b> or higher, stop: this file is not for it.</>}</li><li>All settings on it are erased, and its warranty may end.</li>
        {auto ? <li>The installation tool's author tested this model. RouterDeck itself was only tried on an R8000, and cannot put the original firmware back on this one. Save it first from {link('https://www.netgear.com/support/', 'Netgear')}.</li> : <li>Read first how it is installed, and how to go back: {link(files.wiki, 'OpenWrt\'s device page')}.</li>}</ul>
      <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />The label says {files.name}, and this is a spare router</label>
      {sure && auto && <ol className="setup"><li className={seen?.found && seen.match ? 'done' : 'now'}><b>Connect it</b><p>Stay on your home Wi-Fi. Run a cable from this computer to port 1 of the router, and switch it on.</p><Action kind={seen?.found && seen.match ? '' : 'primary'} run={look}>Check the router</Action>{seen && <Answer seen={seen} auto name={files.name} />}</li>
        {seen?.found && seen.match && <li className="now"><b>Install</b>{!fw.npcap && <p>Windows needs the free Npcap driver: {link('https://npcap.com/#download', 'npcap.com')}. Leave "WinPcap API-compatible Mode" ticked.</p>}<label className="field pick">Type INSTALL to confirm<input value={word} spellCheck={false} onChange={(e) => setWord(e.target.value)} /></label>{word === 'INSTALL' ? <Action kind="danger" run={async () => { await api(`${url}/install`, 'POST', { confirm: word }); setWord(''); await reload(); }}>Download and install</Action> : <button disabled>Download and install</button>}</li>}</ol>}
      {sure && !auto && <>{files.how === 'special' && <div className="result info"><Status level="info">For experts</Status><p>This model usually needs a special method, or how it is installed is not recorded. Follow its device page, not the general steps.</p></div>}
        {!first && <p className="note">There is no file for a simple first installation.</p>}
        <ol className="setup"><li className={saved ? 'done' : 'now'}><b>Get the file</b><ul className="rows">{files.images.map((i) => <li key={i.name}><div><b>{i.use === 'first' ? 'First installation' : 'Only if it already runs OpenWrt'}</b><small>{i.name}{i.size > 0 && `, ${(i.size / 1e6).toFixed(1)} MB`}</small></div><Action run={async () => setSaved((await api<{ path: string }>(url, 'POST', { name: i.name })).path)}>Download and check</Action></li>)}</ul>{files.special > 0 && <p className="note">{link(files.page, `${files.special} more files for special methods`)}</p>}{saved && <><Status level="good">Checked and saved</Status><p><code>{saved}</code></p></>}</li>
          {saved && <li className={seen?.found ? 'done' : 'now'}><b>Connect it</b><p>Stay on your home Wi-Fi. Run a cable from this computer to a numbered port of the router.</p><Action run={look}>Check the router</Action>{seen && <Answer seen={seen} name={files.name} />}</li>}
          {saved && seen?.found && !seen.openwrt && files.how === 'page' && <li className="now"><b>Install it on its own page</b><ol className="numbered"><li><a className="button" href={`http://${seen.ip}`} target="_blank" rel="noreferrer">Open the router's page</a> and sign in.</li><li>Find Firmware Update or Upgrade. Often it is under Administration, System or Advanced.</li><li>Turn off any option to keep the settings, choose the saved file, and start.</li><li>Wait 5 minutes and do not switch anything off. If the page refuses the file, stop and read the device page.</li></ol></li>}
          {saved && seen?.found && <li className="now"><b>Take over</b><p>When it runs OpenWrt, RouterDeck controls it from here.</p><Action kind="primary" run={done}>It is installed</Action></li>}</ol></>}</>}
  </>;
}
function Answer({ seen, auto, name }: { seen: Seen; auto?: boolean; name: string }) {
  if (!seen.found) return <p role="status"><Status level="warning">No router answers</Status> Check the power and the cable, wait a minute, and try again.</p>;
  if (seen.openwrt) return <p role="status"><Status level="good">It runs OpenWrt</Status></p>;
  if (seen.match) return <p role="status"><Status level="good">It says it is {seen.said}</Status></p>;
  return <p role="status"><Status level={auto || seen.said ? 'warning' : 'info'}>{seen.said ? `It says it is ${seen.said}` : 'It does not say which model it is'}</Status> {auto ? `Automatic installation needs a router that itself says ${name}. Nothing was changed.` : 'Compare its label once more before you go on.'}</p>;
}
