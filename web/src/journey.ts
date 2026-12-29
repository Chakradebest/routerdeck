import type { AppState } from './api.ts';

export type Fleet = AppState['fleet'][number];
export type StepId = 'found' | 'version' | 'firmware' | 'signin' | 'password' | 'wifi' | 'protect' | 'use';
export interface Step { id: StepId; title: string; done: boolean }
/** Linksys firmware that this app can control as it is. */
export const speaksLinksys = (f: Fleet) => Boolean(f.linksys) || (f.detected?.method ?? '').startsWith('Linksys JNAP');
export const runsOpenWrt = (f: Fleet) => !speaksLinksys(f) && Boolean(f.managed || f.mac || /openwrt|luci/i.test(f.detected?.model ?? ''));

/** An address alone proves nothing. The router has to have said something. */
export const answers = (f: Fleet) => runsOpenWrt(f) || Boolean(f.detected?.model) || Object.values(f.detected?.ports ?? {}).some(Boolean);

/** Only a router with its own page is worth finding by cable. Switches, repeaters and app-managed systems are used where they are. */
export const byCable = (f: Fleet) => runsOpenWrt(f) || speaksLinksys(f) || (f.kind === 'router' && f.control !== 'app');

/** The whole system in one place: every router has a short list of steps, and only the first open one is shown. */
export function journey(f: Fleet): Step[] {
  const m = f.managed, open = runsOpenWrt(f), known = f.revisions.length === 0 || f.revision !== '';
  const steps: Step[] = [{ id: 'found', title: 'Connect it', done: f.ip !== '' && answers(f) }, { id: 'version', title: 'Check its version', done: known || open }];
  if (speaksLinksys(f)) return [steps[0]!, { id: 'signin', title: 'Sign in', done: f.linksys !== undefined }];
  if (!byCable(f)) return [...(f.revisions.length ? [steps[1]!] : []), { id: 'use', title: 'Use it', done: f.ready }];
  if (f.model !== 'r8000' && !open) return [...steps, { id: 'use', title: 'Choose what to do with it', done: f.ready }];
  return [...steps, { id: 'firmware', title: 'Install OpenWrt', done: open }, { id: 'signin', title: 'Sign in', done: m !== undefined }, { id: 'password', title: 'Set a password', done: m !== undefined && !m.noPassword },
    { id: 'wifi', title: 'Set up Wi-Fi', done: m !== undefined && (m.radios.length === 0 || m.networks.some((n) => n.live && !n.uplink)) }, { id: 'protect', title: 'Turn on protection', done: m !== undefined && (!m.filter || m.filter.on) }];
}
export const currentStep = (f: Fleet) => journey(f).find((s) => !s.done);

export interface Next { title: string; text: string; button: string; to: string; level: 'info' | 'warning' | 'critical' | 'good' }
/** The one thing worth doing now, for the home page. */
export function nextStep(s: AppState): Next {
  if (s.pending && ['applying', 'waiting', 'unreachable', 'reverting'].includes(s.pending.phase)) return { level: 'warning', title: 'A change is waiting for you', text: s.pending.title, button: 'Look at it', to: `routers/${s.pending.fleetId}` };
  if (s.onMain && s.internetVia && s.network && s.internetVia !== s.network.interfaceAlias) return { level: 'critical', title: 'Your internet goes through the wrong router', text: 'This computer now uses the router on the cable for internet.', button: 'Fix it', to: 'routers/add' };
  if (s.networkError && !s.network) return { level: 'warning', title: 'This computer is not on a network', text: 'Join your home Wi-Fi first.', button: 'Get help', to: 'help' };
  const bad = s.findings.find((f) => f.severity === 'critical');
  if (bad) return { level: 'critical', title: bad.title, text: bad.advice ?? bad.evidence, button: 'See details', to: 'network/checkup' };
  if (!s.fleet.length) return { level: 'info', title: 'Add your first router, repeater or switch', text: 'The app finds out what it is and what it can do.', button: 'Add equipment', to: 'routers' };
  const open = s.fleet.map((f) => ({ f, step: currentStep(f) })).find(({ f, step }) => step && step.id !== 'use' && f.ip);
  if (open) return { level: 'info', title: `${open.step!.title}: ${open.f.name}`, text: 'Continue where you left off.', button: 'Continue', to: `routers/${open.f.id}` };
  if (!s.milestones.scan) return { level: 'info', title: 'See who is on your network', text: 'One scan shows every device, and new ones are announced from then on.', button: 'Scan my network', to: 'network/devices' };
  const found = s.suggestions[0];
  if (found) return { level: 'info', title: `Is this yours? ${found.name}`, text: 'It is already on your network. Add it to see what it can do.', button: 'Have a look', to: 'routers' };
  const rest = s.fleet.find((f) => !f.ip && currentStep(f));
  if (rest) return { level: 'info', title: `Next: ${rest.name}`, text: 'Pick up where you left off.', button: 'Start', to: `routers/${rest.id}` };
  return { level: 'good', title: 'Everything is in order', text: 'Nothing needs your attention.', button: 'See my network', to: 'network/devices' };
}
