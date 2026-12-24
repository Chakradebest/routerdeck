import type { Stability } from '../types.ts';

export function summarise(target: string, samples: { ms: number | null }[]): Stability {
  const ok = samples.map((s) => s.ms).filter((v): v is number => v !== null);
  if (samples.length < 5) return { target, sent: samples.length, lossPct: 0, verdict: 'no data' };
  const lossPct = ((samples.length - ok.length) / samples.length) * 100;
  if (ok.length === 0) return { target, sent: samples.length, lossPct, verdict: 'poor' };
  const sorted = [...ok].sort((a, b) => a - b);
  const avgMs = ok.reduce((a, b) => a + b, 0) / ok.length;
  const p95Ms = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]!;
  let jitter = 0;
  for (let i = 1; i < ok.length; i++) jitter += Math.abs(ok[i]! - ok[i - 1]!);
  const jitterMs = ok.length > 1 ? jitter / (ok.length - 1) : 0;
  const verdict = lossPct >= 5 ? 'poor' : lossPct >= 1 || jitterMs > 30 ? 'unstable' : jitterMs > 10 || avgMs > 80 ? 'good' : 'excellent';
  return { target, sent: samples.length, lossPct, avgMs, p95Ms, jitterMs, verdict };
}
