import { useEffect, useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { api } from './api.ts';
import { Action, Card, Status } from './ui.tsx';

interface Hit { id?: string; name: string; note: string }
interface Files { id: string; name: string; version: string; page: string; wiki: string; special: number; images: { name: string; size: number; use: 'first' | 'upgrade' }[] }

/** The right OpenWrt file for any router. The app fetches and checks it; the owner installs it on the router's own page. */
export function FirmwareFinder({ models }: { models: number }) {
  const [q, setQ] = useState(''), [hits, setHits] = useState<Hit[]>([]), [files, setFiles] = useState<Files>(), [sure, setSure] = useState(false), [saved, setSaved] = useState('');
  useEffect(() => { let live = true; const t = setTimeout(() => void api<Hit[]>(`/models?q=${encodeURIComponent(q)}`).then((h) => { if (live) setHits(h); }).catch(() => undefined), 200); return () => { live = false; clearTimeout(t); }; }, [q]);
  const choose = async (id: string) => { setFiles(await api<Files>(`/models/${encodeURIComponent(id)}`)); setSure(false); setSaved(''); };
  const link = (to: string, text: string) => <a href={to} target="_blank" rel="noreferrer">{text} <ExternalLink size={13} aria-hidden /></a>;
  return <Card title="Get firmware for any router" sub={`Finds the exact OpenWrt file among ${models.toLocaleString()} models and checks it. Also says when a device has none.`} wide>
    {!files ? <><label className="search"><Search size={17} aria-hidden /><input type="search" value={q} placeholder="For example D-Link DIR-878, RE305 or EA7500" aria-label="Search firmware" onChange={(e) => setQ(e.target.value)} /></label>
      <ul className="rows hits">{hits.map((h) => <li key={h.id ?? h.name}><div><b>{h.name}</b><small>{h.note}</small></div>{h.id ? <Action run={() => choose(h.id!)}>Choose</Action> : <Status level="info">Own firmware only</Status>}</li>)}</ul>
      {q.length > 1 && hits.length === 0 && <p className="note">Not found. Check the name on the label. If it is right, OpenWrt has no files for it.</p>}</>
      : <><p><b>{files.name}</b>, OpenWrt {files.version} <Action run={async () => setFiles(undefined)}>Choose another</Action></p>
        <ul className="warnings"><li>The model <b>and version</b> on the router's label must be exactly this. A file for another version can break it for good.</li><li>All settings on the router are erased, and its warranty may end.</li><li>Read how it is installed on this model first: {link(files.wiki, 'OpenWrt\'s device page')}. Some need a special method.</li></ul>
        <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />The label says {files.name}, and I read its page</label>
        <ul className="rows">{files.images.map((i) => <li key={i.name}><div><b>{i.use === 'first' ? 'First installation' : 'Only if it already runs OpenWrt'}</b><small>{i.name}{i.size > 0 && `, ${(i.size / 1e6).toFixed(1)} MB`}</small></div>{sure ? <Action run={async () => setSaved((await api<{ path: string }>(`/models/${encodeURIComponent(files.id)}`, 'POST', { name: i.name })).path)}>Download and check</Action> : <button disabled>Download and check</button>}</li>)}</ul>
        {!files.images.some((i) => i.use === 'first') && <p className="note">There is no file for a simple first installation. This model needs a special method, described on its page.</p>}
        {files.special > 0 && <p className="note">{link(files.page, `${files.special} more files for special methods`)}</p>}
        {saved && <div className="result" role="status"><Status level="good">Checked and saved</Status><p><code>{saved}</code></p><ol className="numbered"><li>Connect a cable from this computer to a LAN port of the router.</li><li>Open the router's own page. Its address is on the label.</li><li>Find Firmware update or Upgrade, choose the saved file, and start.</li><li>Wait 5 minutes and do not switch anything off.</li><li>Come back here and choose Find a router by cable. OpenWrt is at 192.168.1.1.</li></ol></div>}</>}
  </Card>;
}
