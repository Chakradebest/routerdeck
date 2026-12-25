/** Themes follow the same rules as Sorty: a coloured frame, a calm content area, and one accent. */
type Lch = readonly [number, number, number];
export interface Theme { id: string; name: string; group: string; gray: readonly [number, number]; accent: readonly [number, number]; light?: readonly [number, number]; frame?: { light: Lch; dark: Lch }; ink?: boolean; deeper?: number; darkOnly?: boolean; corners?: number; size?: number; strong?: boolean; titles?: string }
export const THEMES: Theme[] = [
  { id: 'fjord', name: 'Fjord', group: 'Everyday', gray: [235, 0.014], accent: [232, 0.105], frame: { light: [0.945, 0.018, 235], dark: [0.215, 0.016, 235] } },
  { id: 'graphite', name: 'Graphite', group: 'Everyday', gray: [265, 0.006], accent: [262, 0.17], ink: true },
  { id: 'dots', name: 'Dot Matrix', group: 'Everyday', gray: [0, 0], accent: [27, 0.2], frame: { light: [0.93, 0, 0], dark: [0.145, 0, 0] }, ink: true, deeper: 0.06, titles: 'Bahnschrift' },
  { id: 'blackout', name: 'Blackout', group: 'Everyday', gray: [260, 0.004], accent: [235, 0.1], deeper: 0.215, darkOnly: true },
  { id: 'arcade', name: 'Arcade', group: 'Playful', gray: [285, 0.022], accent: [178, 0.14], light: [0.47, 0.86], frame: { light: [0.905, 0.05, 178], dark: [0.17, 0.06, 285] }, deeper: 0.04, corners: 1.3 },
  { id: 'mixtape', name: 'Mixtape', group: 'Playful', gray: [300, 0.014], accent: [305, 0.17], frame: { light: [0.905, 0.12, 85], dark: [0.23, 0.05, 305] }, corners: 1.3 },
  { id: 'space-camp', name: 'Space Camp', group: 'Playful', gray: [268, 0.02], accent: [42, 0.15], frame: { light: [0.9, 0.05, 292], dark: [0.2, 0.065, 275] }, corners: 1.5 },
  { id: 'matcha', name: 'Matcha', group: 'Warm', gray: [120, 0.012], accent: [128, 0.1], frame: { light: [0.915, 0.05, 118], dark: [0.225, 0.025, 125] } },
  { id: 'vinyl', name: 'Vinyl', group: 'Warm', gray: [205, 0.012], accent: [33, 0.17], frame: { light: [0.905, 0.035, 205], dark: [0.225, 0.03, 210] } },
  { id: 'night-shift', name: 'Night Shift', group: 'Warm', gray: [65, 0.01], accent: [72, 0.12], frame: { light: [0.92, 0.025, 75], dark: [0.145, 0.012, 65] }, deeper: 0.055 },
  { id: 'titanium', name: 'Titanium', group: 'Work', gray: [75, 0.005], accent: [75, 0.012], light: [0.36, 0.86], frame: { light: [0.9, 0.006, 75], dark: [0.2, 0.004, 75] }, corners: 0.7 },
  { id: 'large-print', name: 'Large Print', group: 'Work', gray: [0, 0], accent: [255, 0.16], light: [0.38, 0.83], frame: { light: [0.97, 0, 0], dark: [0.12, 0, 0] }, ink: true, deeper: 0.07, size: 1.2, strong: true },
];
const STEPS = {
  light: { canvas: 0.955, surface: 0.99, raised: 0.965, text: 0.22, 'text-2': 0.43, 'control-line': 0.56 },
  dark: { canvas: 0.215, surface: 0.265, raised: 0.315, text: 0.965, 'text-2': 0.79, 'control-line': 0.62 },
} as const;
export type Rgb = [number, number, number];
export function toRgb([l, c, h]: Lch): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180), L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S].map((v) => { const x = Math.min(1, Math.max(0, v)); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)); }) as Rgb;
}
export const hex = (c: Rgb) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const lum = (c: Rgb) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }) as Rgb; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: Rgb, b: Rgb) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };

export function colorsOf(t: Theme, mode: 'light' | 'dark'): Record<string, Rgb> {
  const dark = mode === 'dark', s = STEPS[mode], out: Record<string, Rgb> = {};
  for (const [role, l] of Object.entries(s)) {
    const area = role === 'canvas' || role === 'surface' || role === 'raised', strong = t.strong && !area ? (dark ? 0.09 : -0.09) : 0;
    out[role] = toRgb([Math.min(0.99, Math.max(0, l + strong - (dark && area ? t.deeper ?? 0 : 0))), t.gray[1] * (!dark && role === 'surface' ? 0.35 : 1), t.gray[0]]);
  }
  if (t.frame) out.canvas = toRgb(t.frame[mode]);
  const accent = toRgb([t.light?.[dark ? 1 : 0] ?? (dark ? 0.78 : 0.5), t.accent[1], t.accent[0]]), ink = out.text!, paper = toRgb([dark ? 0.2 : 0.995, 0, 0]), on = (c: Rgb) => { const w = toRgb([0.995, 0, 0]), k = toRgb([0.19, 0, 0]); return contrast(w, c) >= contrast(k, c) ? w : k; };
  return { ...out, accent, primary: t.ink ? ink : accent, 'on-primary': t.ink ? paper : on(accent) };
}
export const findTheme = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0]!;
export function applyTheme(id: string, mode: 'light' | 'dark') {
  const t = findTheme(id), m = t.darkOnly ? 'dark' : mode, root = document.documentElement, c = colorsOf(t, m);
  root.dataset.mode = m;
  for (const [k, v] of Object.entries(c)) root.style.setProperty(`--${k}`, hex(v));
  root.style.setProperty('--corner', String(t.corners ?? 1)); root.style.fontSize = `${(t.size ?? 1) * 100}%`;
  root.style.setProperty('--title-font', t.titles ? `"${t.titles}",` : '');
  (window as { desktop?: { frame(symbol: string): void } }).desktop?.frame(hex(c.text!));
}
