import { WORDLIST } from './words.ts';

export const KINDS = [
  { id: 'words', label: 'Words', about: 'Easy to read out and type on a TV or phone' },
  { id: 'simple', label: 'Letters and numbers', about: 'No characters that look alike' },
  { id: 'strong', label: 'Random with symbols', about: 'For a password manager' },
  { id: 'max', label: 'Maximum', about: '63 characters, the Wi-Fi limit. Only practical with copy and paste' },
] as const;
export type Kind = (typeof KINDS)[number]['id'];
const SETS = { simple: 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', strong: 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!#%+=?@_-' };

/** Even choice from 0..n-1. Values that would favour low numbers are thrown away. */
function pick(n: number): number {
  const limit = Math.floor(2 ** 32 / n) * n, v = new Uint32Array(1);
  do crypto.getRandomValues(v); while (v[0]! >= limit);
  return v[0]! % n;
}
const chars = (set: string, n: number) => Array.from({ length: n }, () => set[pick(set.length)]).join('');
export const generate = (k: Kind): string => (k === 'words' ? Array.from({ length: 6 }, () => WORDLIST[pick(WORDLIST.length)]).join('-') : k === 'simple' ? chars(SETS.simple, 16) : k === 'strong' ? chars(SETS.strong, 20) : chars(SETS.simple, 63));
