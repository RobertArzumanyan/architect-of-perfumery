/**
 * Global theme (Phase 2 §E): read from GET /public/bootstrap, re-checked on focus, route change and
 * every 60 s and when the tab becomes visible again, via GET /public/theme. Switching swaps data-theme in place (no reload, cart untouched).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { publicApi } from '../services/endpoints';
import { isEditorFrame } from '../cms/markers';

const ThemeContext = createContext({ theme: 'regular', bootstrap: null });

export function ThemeProvider({ children }) {
  const initial = document.documentElement.dataset.theme === 'christmas' ? 'christmas' : 'regular';
  const [state, setState] = useState({ theme: initial, version: 0, contentVersion: 0, bootstrap: null });
  // Website-editor preview: the editor chooses which theme to preview (never written to the server).
  const [forced, setForced] = useState(null);
  useEffect(() => {
    if (!isEditorFrame()) return undefined;
    const onMsg = (e) => { if (e.origin === window.location.origin && e.data && e.data.source === 'aop-editor' && e.data.type === 'theme') setForced(e.data.theme); };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  const location = useLocation();

  // Bootstrap carries localised data (delivery names, policy titles, business address): reload it per language.
  const lang = location.pathname.startsWith('/admin') ? 'hy' : ((/^\/(hy|ru)(?=\/|$)/.exec(location.pathname) || [null, 'en'])[1]);
  useEffect(() => {
    let alive = true;
    publicApi.bootstrap().then((b) => alive && setState((x) => ({ ...x, theme: b.theme, version: b.themeVersion, bootstrap: b, bootstrapError: null })))
      .catch((e) => alive && setState((x) => ({ ...x, bootstrapError: e }))); // pages show an error + retry instead of waiting forever
    return () => { alive = false; };
  }, [lang]);

  useEffect(() => {
    let alive = true;
    const check = () => publicApi.theme().then((r) => {
      if (!alive) return;
      setState((s) => {
        if (r.version === s.version && r.theme === s.theme && r.contentVersion === s.contentVersion) return s;
        if (r.theme !== s.theme) publicApi.bootstrap().then((b) => alive && setState((x) => ({ ...x, bootstrap: b }))).catch(() => {});
        return { ...s, theme: r.theme, version: r.version, contentVersion: r.contentVersion ?? s.contentVersion };
      });
    }).catch(() => {});
    const id = setInterval(check, 60_000);
    // Returning to the tab also re-checks (mobile browsers often fire visibilitychange without window focus).
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; clearInterval(id); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  useEffect(() => { publicApi.theme().then((r) => setState((s) => (r.theme === s.theme && r.contentVersion === s.contentVersion ? s : { ...s, theme: r.theme, version: r.version, contentVersion: r.contentVersion ?? s.contentVersion }))).catch(() => {}); }, [location.pathname]);

  const theme = forced || state.theme;
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  /** Re-read bootstrap now (after the admin switch, so the admin sees the change without waiting for the poll). */
  const refresh = useCallback(() => publicApi.bootstrap().then((b) => setState((x) => ({ ...x, theme: b.theme, version: b.themeVersion, bootstrap: b, bootstrapError: null })))
    .catch((e) => { setState((x) => ({ ...x, bootstrapError: e })); throw e; }), []);
  const value = useMemo(() => ({ ...state, theme, liveTheme: state.theme, previewTheme: forced, refresh }), [state, theme, forced, refresh]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
export const useIsChristmas = () => useContext(ThemeContext).theme === 'christmas';
