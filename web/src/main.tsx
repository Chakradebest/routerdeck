import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CircleQuestionMark, House, Network, Router, Settings } from 'lucide-react';
import { api, type AppState } from './api.ts';
import { HelpPage } from './help.tsx';
import { HomePage } from './home.tsx';
import { NetworkPage } from './network.tsx';
import { PendingBar } from './pending.tsx';
import { RoutersPage } from './routers.tsx';
import { SettingsPage } from './settings.tsx';
import { applyTheme } from './themes.ts';
import { Segments } from './ui.tsx';
import './styles.css';

const NAV = [['home', 'Home', House], ['routers', 'My equipment', Router], ['network', 'My network', Network], ['help', 'Help', CircleQuestionMark]] as const;
const systemDark = matchMedia('(prefers-color-scheme: dark)'), mac = (window as { desktop?: { platform: string } }).desktop?.platform === 'darwin';

function App() {
  const [s, setS] = useState<AppState>(), [error, setError] = useState<string>(), [path, setPath] = useState(() => location.hash.slice(1) || 'home'), [dark, setDark] = useState(systemDark.matches);
  const reload = useCallback(async () => { try { setS(await api<AppState>('/state')); setError(undefined); } catch (e) { setError((e as Error).message); } }, []);
  useEffect(() => { void reload(); const t = setInterval(() => { if (!document.hidden) void reload(); }, 4000); return () => clearInterval(t); }, [reload]);
  useEffect(() => { const f = () => { setPath(location.hash.slice(1) || 'home'); document.querySelector('main')?.scrollTo(0, 0); }, d = () => setDark(systemDark.matches); addEventListener('hashchange', f); systemDark.addEventListener('change', d); return () => { removeEventListener('hashchange', f); systemDark.removeEventListener('change', d); }; }, []);
  const theme = s?.prefs.theme ?? 'fjord', mode = s?.prefs.mode ?? 'auto', isDark = mode === 'auto' ? dark : mode === 'dark';
  useEffect(() => applyTheme(theme, isDark ? 'dark' : 'light'), [theme, isDark]);
  const go = (to: string) => { location.hash = to; }, [place, ...rest] = path.split('/') as [string, ...string[]], pro = s?.prefs.level === 'pro';
  const page = s && { s, reload, go, sub: rest.join('/'), pro }, unread = s?.notices.filter((n) => !n.read).length ?? 0;
  return <>
    <div className={mac ? 'titlebar mac' : 'titlebar'}><img src={`/icons/${s?.prefs.icon ?? 'signature'}.svg`} alt="" width={18} height={18} />RouterDeck</div>
    <nav aria-label="Main">{NAV.map(([id, label, Icon]) => <a key={id} href={`#${id}`} aria-current={place === id ? 'page' : undefined}><Icon size={18} aria-hidden /><span>{label}</span></a>)}
      <div className="foot">{s && <Segments label="Level" value={s.prefs.level} items={[['simple', 'Simple'], ['pro', 'Pro']]} set={(level) => void api('/prefs', 'PUT', { level }).then(reload)} />}<a href="#settings" aria-current={place === 'settings' ? 'page' : undefined}><Settings size={18} aria-hidden /><span>Settings</span>{unread > 0 && <em>{unread}</em>}</a></div></nav>
    <main><div className="page">{s && <PendingBar s={s} reload={reload} />}{error && <div className="banner bad" role="alert">{error}</div>}
      {!page ? !error && <p className="empty">Reading your network…</p> : <>{place !== 'home' && !(place === 'routers' && page.sub) && <h1>{place === 'settings' ? 'Settings' : NAV.find(([id]) => id === place)?.[1] ?? 'Not found'}</h1>}
        {place === 'home' ? <HomePage {...page} /> : place === 'routers' ? <RoutersPage {...page} /> : place === 'network' ? <NetworkPage {...page} /> : place === 'help' ? <HelpPage {...page} /> : place === 'settings' ? <SettingsPage {...page} dark={isDark} /> : <p className="empty">This page does not exist.</p>}</>}</div></main></>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
