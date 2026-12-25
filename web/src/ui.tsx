import { useState, type ReactNode } from 'react';
import type { AppState } from './api.ts';
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from 'lucide-react';

export const SEVERITY = { critical: { icon: CircleAlert, label: 'Critical' }, warning: { icon: TriangleAlert, label: 'Warning' }, info: { icon: Info, label: 'Advice' }, good: { icon: CircleCheck, label: 'Good' } } as const;
export function Status({ level, children }: { level: keyof typeof SEVERITY; children?: ReactNode }) {
  const { icon: Icon, label } = SEVERITY[level];
  return <span className={`status ${level}`}><Icon size={15} aria-hidden />{children ?? label}</span>;
}
export function Card({ title, sub, action, children, wide }: { title: string; sub?: string; action?: ReactNode; children: ReactNode; wide?: boolean }) {
  return <section className={wide ? 'card wide' : 'card'}><header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{action}</header>{children}</section>;
}
export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) => <div className="stat"><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</div>;

export function Action({ run, children, kind = '', done }: { run: () => Promise<unknown>; children: ReactNode; kind?: string; done?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ bad: boolean; text: string }>();
  const go = async () => {
    setBusy(true); setMsg(undefined);
    try { await run(); if (done) setMsg({ bad: false, text: done }); } catch (e) { setMsg({ bad: true, text: (e as Error).message }); } finally { setBusy(false); }
  };
  return <span className="action"><button type="button" className={kind} disabled={busy} onClick={() => void go()}>{busy && <LoaderCircle size={15} className="spin" aria-hidden />}{children}</button>{msg && <span role="status" className={msg.bad ? 'msg bad' : 'msg'}>{msg.text}</span>}</span>;
}

export interface PageProps { s: AppState; reload: () => Promise<void>; go: (to: string) => void; sub: string; pro: boolean }
export const Segments = <T extends string>({ label, value, items, set }: { label: string; value: string; items: readonly (readonly [T, string])[]; set: (v: T) => void }) => <div className="range" role="group" aria-label={label}>{items.map(([id, name]) => <button key={id} aria-pressed={value === id} onClick={() => set(id)}>{name}</button>)}</div>;
export const Steps = ({ items }: { items: string[] }) => <ol className="numbered">{items.map((x) => <li key={x}>{x}</li>)}</ol>;
