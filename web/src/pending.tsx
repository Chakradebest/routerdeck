import { useEffect, useState } from 'react';
import { api, type AppState } from './api.ts';
import { Action, Status } from './ui.tsx';

export function PendingBar({ s, reload }: { s: AppState; reload: () => Promise<void> }) {
  const p = s.pending;
  const [now, setNow] = useState(Date.now());
  const [seen, setSeen] = useState(0);
  const open = p && !['kept', 'undone', 'failed'].includes(p.phase);
  useEffect(() => { if (!open) return; const t = setInterval(() => { setNow(Date.now()); void reload(); }, 1000); return () => clearInterval(t); }, [open, reload]);
  if (!p || (!open && seen === p.deadline)) return null;
  const left = Math.max(0, Math.ceil((p.deadline - now) / 1000));
  return <div className={`pending ${p.phase}`} role="alert"><div><b>{p.title}</b><p>{p.message}{open && p.deadline > 0 && ` ${left} seconds left.`}</p>{p.check && p.phase === 'waiting' && <Status level={p.check.ok ? 'good' : 'warning'}>{p.check.text}</Status>}</div>
    {p.phase === 'waiting' && <div className="buttons"><Action kind="primary" run={async () => { await api('/change/keep', 'POST'); await reload(); }}>Keep it</Action><Action run={async () => { await api('/change/undo', 'POST'); await reload(); }}>Go back</Action></div>}
    {!open && <button onClick={() => setSeen(p.deadline)}>Close</button>}</div>;
}
