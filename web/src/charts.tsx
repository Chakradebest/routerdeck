import { useEffect, useRef, useState } from 'react';
import { clock } from './api.ts';

export interface Series { name: string; color: string; points: { ts: number; v: number | null; lost?: number }[] }
const nice = (max: number) => { const p = 10 ** Math.floor(Math.log10(max || 1)); return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= max) ?? max; };

export function LineChart({ series, format, height = 190, label }: { series: Series[]; format: (n: number) => string; height?: number; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number>();
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.max(240, e!.contentRect.width)));
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const base = series[0]?.points ?? [];
  const L = 66, B = 24, T = 10, R = 8;
  const values = series.flatMap((s) => s.points.map((p) => p.v ?? 0));
  const top = nice(values.reduce((a, b) => Math.max(a, b), 1));
  const t0 = base[0]?.ts ?? 0, t1 = base.at(-1)?.ts ?? 1;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (w - L - R);
  const y = (v: number) => T + (1 - v / top) * (height - T - B);
  const timeLabel = (t: number) => (t1 - t0 > 86_400_000 ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }) : clock(t));
  // A missing reply or a monitoring gap breaks the line, so it is never drawn as continuous data.
  const path = (pts: Series['points']) => {
    const gap = Math.max(60_000, ((t1 - t0) / Math.max(1, pts.length)) * 4);
    let d = '', prev: number | undefined;
    for (const p of pts) {
      if (p.v === null) { prev = undefined; continue; }
      d += `${prev === undefined || p.ts - prev > gap ? 'M' : 'L'}${x(p.ts).toFixed(1)},${y(p.v).toFixed(1)}`;
      prev = p.ts;
    }
    return d;
  };
  const point = hover === undefined ? undefined : base[hover];
  const move = (clientX: number) => {
    const px = clientX - (box.current?.getBoundingClientRect().left ?? 0);
    let best = 0;
    base.forEach((p, i) => { if (Math.abs(x(p.ts) - px) < Math.abs(x(base[best]!.ts) - px)) best = i; });
    setHover(best);
  };
  return (
    <div ref={box} className="chart">
      {series.length > 1 && <div className="legend">{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</div>}
      {base.length < 2 ? <div className="empty" style={{ height }}>Collecting samples. The chart appears after about 20 seconds.</div> : <>
        <svg width={w} height={height} role="img" aria-label={label} onPointerMove={(e) => move(e.clientX)} onPointerLeave={() => setHover(undefined)}>
          {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={w - R} y1={y(top * f)} y2={y(top * f)} className={f ? 'grid' : 'axis'} /><text x={L - 10} y={y(top * f) + 4} textAnchor="end">{format(top * f)}</text></g>)}
          <text x={L} y={height - 5}>{timeLabel(t0)}</text><text x={w - R} y={height - 5} textAnchor="end">{timeLabel(t1)}</text>
          {series.map((s) => <path key={s.name} d={path(s.points)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />)}
          {series.length === 1 && base.filter((p) => p.v === null || p.lost).map((p) => <line key={p.ts} x1={x(p.ts)} x2={x(p.ts)} y1={height - B - 7} y2={height - B} stroke="var(--critical)" strokeWidth={2} />)}
          {point && <line x1={x(point.ts)} x2={x(point.ts)} y1={T} y2={height - B} className="cross" />}
          {point && series.map((s) => { const v = s.points[hover!]?.v; return v == null ? null : <circle key={s.name} cx={x(point.ts)} cy={y(v)} r={4.500} fill={s.color} stroke="var(--surface)" strokeWidth={2} />; })}
        </svg>
        {point && <div className="tip" style={{ left: Math.min(x(point.ts) + 12, w - 170) }}><b>{new Date(point.ts).toLocaleString([], { dateStyle: 'short', timeStyle: 'medium' })}</b>{series.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}<em>{s.points[hover!]?.v == null ? 'no reply' : format(s.points[hover!]!.v!)}{s.points[hover!]?.lost ? `, ${s.points[hover!]!.lost} lost` : ''}</em></span>)}</div>}
        <details className="table-view"><summary>Show as table</summary><div><table><thead><tr><th>Time</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead><tbody>
          {base.map((p, i) => ({ p, i })).slice(-40).reverse().map(({ p, i }) => <tr key={p.ts}><td>{new Date(p.ts).toLocaleTimeString()}</td>{series.map((s) => <td key={s.name}>{s.points[i]?.v == null ? 'no reply' : format(s.points[i]!.v!)}</td>)}</tr>)}
        </tbody></table></div></details>
      </>}
    </div>
  );
}

export function LoadBars({ items }: { items: { label: string; value: number; note: string; current: boolean }[] }) {
  const max = Math.max(0.3, ...items.map((i) => i.value));
  return <div className="bars">{items.map((i) => (
    <div key={i.label} className={i.current ? 'bar current' : 'bar'} title={`Channel ${i.label}: relative load ${i.value.toFixed(2)}, ${i.note}`}>
      <span>{i.label}{i.current && <small>you</small>}</span>
      <div><i style={{ width: `${Math.max(0.6, (i.value / max) * 100)}%` }} /></div>
      <em>{i.note}</em>
    </div>))}</div>;
}
