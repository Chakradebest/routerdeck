import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, Archive, Bell, CircleQuestionMark, Download, Gauge, Globe, LayoutDashboard, Network, Plug, Router, Settings, ShieldCheck, SlidersHorizontal, Stethoscope, Users, Wifi as WifiIcon } from 'lucide-react';
import { api, type AppState } from './api.ts';
import * as P from './pages.tsx';
import { InstallPage } from './install.tsx';
import { HelpPage } from './help.tsx';
import { ConnectPage, ControlsPage, PendingBar } from './controls.tsx';
import './styles.css';

const NAV = [
  ['overview', 'Overview', LayoutDashboard], ['map', 'Network map', Network], ['devices', 'Devices', Users], ['wifi', 'Wi-Fi', WifiIcon], ['internet', 'Internet', Globe], ['bandwidth', 'Bandwidth', Activity],
  ['security', 'Security', ShieldCheck], ['diagnostics', 'Diagnostics', Stethoscope], ['connect', 'Connect a router', Plug], ['fleet', 'Routers', Router], ['install', 'Install firmware', Download], ['controls', 'Router controls', SlidersHorizontal], ['backups', 'Backups', Archive], ['notices', 'Notifications', Bell], ['settings', 'Settings', Settings], ['help', 'Help', CircleQuestionMark],
] as const;
const PAGES: Record<string, (p: P.PageProps) => React.ReactNode> = { overview: P.Overview, map: P.MapPage, devices: P.Devices, wifi: P.Wifi, internet: P.Internet, bandwidth: P.Bandwidth, security: P.Security, diagnostics: P.Diagnostics, fleet: P.FleetPage, backups: P.Backups, connect: ConnectPage, install: InstallPage, controls: ControlsPage, notices: P.Notices, help: HelpPage };

function App() {
  const [s, setS] = useState<AppState>();
  const [error, setError] = useState<string>();
  const [page, setPage] = useState(() => location.hash.slice(1) || 'overview');
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') ?? 'dark');
  const reload = useCallback(async () => { try { setS(await api<AppState>('/state')); setError(undefined); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void reload(); const t = setInterval(() => { if (!document.hidden) void reload(); }, 5000); return () => clearInterval(t); }, [reload]);
  useEffect(() => { const f = () => setPage(location.hash.slice(1) || 'overview'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('theme', theme); }, [theme]);
  const go = (p: string) => { location.hash = p; };
  const [section] = page.split('/') as [string];
  const Page = PAGES[section];
  const unread = s?.notices.filter((n) => !n.read).length ?? 0;
  return <>
    <nav aria-label="Main"><div className="brand"><Gauge size={21} aria-hidden /><span>RouterDeck</span></div>{NAV.map(([id, label, Icon]) => <a key={id} href={`#${id}`} aria-current={section === id ? 'page' : undefined}><Icon size={17} aria-hidden /><span>{label}</span>{id === 'notices' && unread > 0 && <em>{unread}</em>}</a>)}</nav>
    <main><div className="title">{section !== 'overview' && <h1>{NAV.find(([id]) => id === section)?.[1] ?? 'Not found'}</h1>}{section !== 'help' && <a href={`#help/${section}`}><CircleQuestionMark size={15} aria-hidden />Help with this page</a>}</div>
      {s && <PendingBar s={s} reload={reload} />}
      {error && <div className="banner bad" role="alert">{error}</div>}
      {!s ? !error && <p className="empty">Reading your network…</p> : section === 'settings' ? <P.SettingsPage s={s} reload={reload} go={go} theme={theme} setTheme={setTheme} /> : Page ? <Page s={s} reload={reload} go={go} /> : <p className="empty">This page does not exist.</p>}
    </main></>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
