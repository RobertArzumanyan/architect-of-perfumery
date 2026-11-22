/**
 * Desktop-only glue, mounted once at the app root when running inside the Windows Desktop Admin App:
 *  - connection indicator + offline banner with "Retry" (state comes from the main-process monitor);
 *  - after reconnection: re-validates the session and reloads all server data in the background (no stale screens,
 *    no lost form input);
 *  - session expiry / sign-out from the main process → back to the desktop sign-in screen;
 *  - menu shortcuts (Ctrl+1…8, F5) → in-app navigation / data refresh;
 *  - refresh-on-focus so changes made in the Web Admin Panel appear when the window is re-activated;
 *  - keeps the main window inside the admin (public pages are only shown inside the editor preview).
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { desktop } from './desktop';
import { useAuth } from '../store/AuthContext';
import { useTheme } from '../store/ThemeContext';
import { revalidate } from '../hooks/useApi';
import s from './desktop.module.css';

const LABEL = { online: 'Միացված է', degraded: 'Սերվերը խնդիրներ ունի', offline: 'Կապ չկա', connecting: 'Միացում…', unconfigured: 'Սերվերը նշված չէ' };
const FOCUS_REFRESH_MS = 15_000;

export function useDesktopConnection() {
  const [conn, setConn] = useState({ state: 'connecting', server: null });
  useEffect(() => {
    if (!desktop) return undefined;
    let alive = true;
    desktop.connection().then((c) => { if (alive && c) setConn(c); }).catch(() => {});
    const off = desktop.onConnection((c) => { if (c) setConn(c); });
    return () => { alive = false; off(); };
  }, []);
  return conn;
}

export default function DesktopBridge() {
  const conn = useDesktopConnection();
  const auth = useAuth();
  const theme = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const prev = useRef(conn.state);
  const lastRefresh = useRef(Date.now());
  const [notice, setNotice] = useState(null);
  const R = useRef({}); R.current = { auth, theme, navigate };

  const refreshAll = () => {
    lastRefresh.current = Date.now();
    revalidate(''); // background reload: screens keep their data, open forms keep what was typed
    R.current.theme.refresh && R.current.theme.refresh().catch(() => {});
  };

  /* reconnection → session + data refresh */
  useEffect(() => {
    const was = prev.current; prev.current = conn.state;
    if ((was === 'offline' || was === 'degraded') && conn.state === 'online') {
      R.current.auth.refresh();
      refreshAll();
      setNotice({ tone: 'ok', text: 'Կապը վերականգնվեց։ Տվյալները թարմացված են։' });
    }
  }, [conn.state]);
  useEffect(() => { if (!notice) return undefined; const t = setTimeout(() => setNotice(null), 4000); return () => clearTimeout(t); }, [notice]);

  /* events from the main process */
  useEffect(() => {
    if (!desktop) return undefined;
    const offs = [
      desktop.onSession((kind) => {
        if (kind === 'expired') setNotice({ tone: 'warn', text: 'Ձեր սեսիան ավարտվել է։ Մուտք գործեք կրկին։' });
        if (kind === 'expired' || kind === 'logout') R.current.auth.refresh();
      }),
      desktop.onNavigate((route) => { if (typeof route === 'string' && /^\/(admin|desktop)/.test(route)) R.current.navigate(route); }),
      desktop.onRefresh(() => { refreshAll(); setNotice({ tone: 'ok', text: 'Տվյալները թարմացված են։' }); }),
      desktop.onFocus(() => { if (Date.now() - lastRefresh.current > FOCUS_REFRESH_MS) refreshAll(); }),
      desktop.onCommand((cmd) => { if (cmd === 'logout') R.current.auth.logout(); }),
    ];
    return () => offs.forEach((off) => off());
  }, []);

  /* the main window is the admin: public routes redirect into it */
  useEffect(() => {
    const p = location.pathname;
    if (!p.startsWith('/admin') && !p.startsWith('/desktop')) navigate(auth.user ? '/admin' : `/desktop/login`, { replace: true });
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const offline = conn.state === 'offline' || conn.state === 'degraded';
  let host = '';
  try { host = conn.server ? new URL(conn.server).host : ''; } catch { /* ignore */ }
  return (
    <>
      {offline && (
        <div className={s.offline} role="alert" data-testid="desktop-offline">
          <strong>{conn.state === 'offline' ? 'Սերվերի հետ կապ չկա' : 'Սերվերը ժամանակավորապես անհասանելի է'}</strong>
          <span>Ձեր բաց ձևաթղթերը պահպանված են այս պատուհանում, բայց փոփոխությունները չեն պահպանվի սերվերում մինչև կապի վերականգնումը։ Միացումը փորձվում է ավտոմատ։</span>
          <button type="button" onClick={() => desktop.retryConnection()} data-testid="desktop-retry">Կրկնել հիմա</button>
        </div>
      )}
      <div className={s.status} data-state={conn.state} data-testid="desktop-status" title={conn.lastError || conn.server || ''}>
        <i /><span data-testid="desktop-status-text">{LABEL[conn.state] || conn.state}{host ? ` · ${host}` : ''}</span>
        {auth.user && (
          <>
            <span className={s.sep} />
            <span className={s.who}>{auth.user.email}</span>
            <button type="button" className={s.out} onClick={() => auth.logout()} data-testid="desktop-logout" title="Ելք հաշվից (Ctrl+Shift+L)">Ելք</button>
          </>
        )}
      </div>
      {notice && <div className={s.notice} data-tone={notice.tone} role="status" data-testid="desktop-notice">{notice.text}</div>}
    </>
  );
}
