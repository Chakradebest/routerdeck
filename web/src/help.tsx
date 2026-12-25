import { useState } from 'react';
import { Search } from 'lucide-react';
import { GUIDES, PROBLEMS, WORDS } from './help-content.ts';
import { Card, Steps, type PageProps } from './ui.tsx';

export function HelpPage({ go, sub }: PageProps) {
  const [q, setQ] = useState(''), words = q.trim().toLowerCase().split(/\s+/).filter(Boolean), hit = (x: unknown) => { const t = JSON.stringify(x).toLowerCase(); return words.every((w) => t.includes(w)); };
  const guides = GUIDES.filter(hit), problems = PROBLEMS.filter(hit), glossary = WORDS.filter(hit), open = (id: string) => words.length > 0 || id === sub;
  return <>
    <label className="search"><Search size={17} aria-hidden /><input type="search" value={q} placeholder="What do you need? For example: slow, password, ads" aria-label="Search help" onChange={(e) => setQ(e.target.value)} /></label>
    {problems.length > 0 && (words.length > 0 || PROBLEMS.some((p) => p.id === sub)) && <Problems list={problems} open={open} />}
    {guides.length > 0 && <Card title="Show me how" wide>{guides.map((g) => <details key={g.id} className="fold" open={open(g.id) || (!words.length && !sub && g.id === 'start')}><summary><b>{g.title}</b><span>{g.when}</span></summary><Steps items={g.steps} /><button onClick={() => go(g.to)}>{g.button}</button></details>)}</Card>}
    {problems.length > 0 && !words.length && !PROBLEMS.some((p) => p.id === sub) && <Problems list={problems} open={open} />}
    {glossary.length > 0 && <Card title="Words explained" wide><dl className="words">{glossary.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></Card>}
    {words.length > 0 && !guides.length && !problems.length && !glossary.length && <p className="empty">Nothing found. Try one simpler word.</p>}
  </>;
}
const Problems = ({ list, open }: { list: typeof PROBLEMS; open: (id: string) => boolean }) => <Card title="Fix a problem" wide>{list.map((p) => <details key={p.id} className="fold" open={open(p.id)}><summary><b>{p.title}</b></summary><p>{p.text}</p></details>)}</Card>;
