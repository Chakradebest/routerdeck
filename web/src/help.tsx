import { useEffect, useState } from 'react';
import { Check, Circle, Search } from 'lucide-react';
import type { PageProps } from './pages.tsx';
import { Card } from './ui.tsx';
import { GUIDES, PROBLEMS, TOPICS, WORDS } from './help-content.ts';

type Milestone = keyof PageProps['s']['milestones'];
const PATH: { level: string; about: string; tasks: [Milestone, string, string][] }[] = [
  { level: 'Beginner', about: 'Know your own network', tasks: [['scan', 'Scan your network', 'devices'], ['named', 'Name one device', 'devices'], ['report', 'Download a report', 'settings']] },
  { level: 'Comfortable', about: 'Meet your spare routers', tasks: [['recorded', 'Record a spare router', 'fleet'], ['inspected', 'Inspect it without a login', 'fleet'], ['scanned', 'Check your devices for open doors', 'security']] },
  { level: 'Pro', about: 'Take control, safely', tasks: [['flashed', 'Install OpenWrt on the R8000', 'install'], ['connected', 'Connect to an OpenWrt router', 'controls'], ['kept', 'Make a change and keep it', 'controls'], ['undone', 'Let a change undo itself', 'controls']] },
];

export function HelpPage({ s, go }: PageProps) {
  const [q, setQ] = useState('');
  const target = location.hash.split('/')[1];
  useEffect(() => { if (target) document.getElementById(`help-${target}`)?.scrollIntoView({ block: 'start' }); }, [target]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (...parts: unknown[]) => { const t = JSON.stringify(parts).toLowerCase(); return words.every((w) => t.includes(w)); };
  const topics = TOPICS.filter((t) => hit(t)), guides = GUIDES.filter((g) => hit(g)), problems = PROBLEMS.filter((p) => hit(p)), glossary = WORDS.filter((w) => hit(w));
  const all = PATH.flatMap((l) => l.tasks), done = all.filter(([k]) => s.milestones[k]).length;
  return <>
    <label className="search"><Search size={17} aria-hidden /><input type="search" value={q} placeholder="Search help, for example: password, slow, channel" aria-label="Search help" onChange={(e) => setQ(e.target.value)} /></label>
    {!words.length && <Card title="From beginner to pro" sub={`${done} of ${all.length} done. These tick themselves when you have really done them.`} wide>
      <div className="grid three">{PATH.map((l) => <div key={l.level} className="level"><b>{l.level}</b><p className="note">{l.about}</p><ul className="tasks">{l.tasks.map(([k, label, page]) => <li key={k} className={s.milestones[k] ? 'done' : ''}>{s.milestones[k] ? <Check size={17} className="good" aria-label="Done" /> : <Circle size={17} aria-label="Not done yet" />}<button className="link" onClick={() => go(page)}>{label}</button></li>)}</ul></div>)}</div></Card>}
    {guides.length > 0 && <Card title="Step by step" sub="Pick what you want to do." wide>{guides.map((g) => <details key={g.id} className="fold" open={words.length > 0}><summary><b>{g.title}</b><span>{g.when}</span></summary><ol>{g.steps.map((x) => <li key={x}>{x}</li>)}</ol><button onClick={() => go(g.page)}>{g.pageLabel}</button></details>)}</Card>}
    {problems.length > 0 && <Card title="When something goes wrong" wide>{problems.map(([a, b]) => <details key={a} className="fold" open={words.length > 0}><summary><b>{a}</b></summary><p>{b}</p></details>)}</Card>}
    {topics.length > 0 && <Card title="Every page explained" wide>{topics.map((t) => <details key={t.id} id={`help-${t.id}`} className="fold" open={words.length > 0 || t.id === target}><summary><b>{t.title}</b><span>{t.intro}</span></summary><dl>{t.can.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>{t.tip && <p className="tip-line"><b>Tip:</b> {t.tip}</p>}<button onClick={() => go(t.id)}>Open {t.title}</button></details>)}</Card>}
    {glossary.length > 0 && <Card title="Words explained" wide><dl className="words">{glossary.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></Card>}
    {!words.length && <Card title="What RouterDeck will not do" wide><ul className="warnings"><li>Open or change your protected main router.</li><li>Install firmware on anything but the Netgear R8000.</li><li>Scan files for viruses. Windows Security does that.</li><li>Change routers that run original firmware or FreshTomato.</li><li>Send information about your network to anyone.</li></ul></Card>}
    {words.length > 0 && topics.length + guides.length + problems.length + glossary.length === 0 && <p className="empty">Nothing found for "{q}". Try one simpler word.</p>}
  </>;
}
