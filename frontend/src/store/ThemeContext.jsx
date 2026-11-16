/**
 * Global theme (Phase 2 §E): read from GET /public/bootstrap, re-checked on focus, route change and
 * every 60 s via GET /public/theme. Switching swaps data-theme in place (no reload, cart untouched).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { publicApi } from '../services/endpoints';

const ThemeContext = createContext({ theme: 'regular', bootstrap: null });

export function ThemeProvider({ children }) {
  const initial = document.documentElement.dataset.theme === 'christmas' ? 'christmas' : 'regular';
  const [state, setState] = useState({ theme: initial, version: 0, bootstrap: null });
  const location = useLocation();

  useEffect(() => {
    publicApi.bootstrap().then((b) => setState({ theme: b.theme, version: b.themeVersion, bootstrap: b })).catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    const check = () => publicApi.theme().then((r) => {
      if (!alive) return;
      setState((s) => {
        if (r.version === s.version && r.theme === s.theme) return s;
        if (r.theme !== s.theme) publicApi.bootstrap().then((b) => alive && setState((x) => ({ ...x, bootstrap: b }))).catch(() => {});
        return { ...s, theme: r.theme, version: r.version };
      });
    }).catch(() => {});
    const id = setInterval(check, 60_000);
    window.addEventListener('focus', check);
    return () => { alive = false; clearInterval(id); window.removeEventListener('focus', check); };
  }, []);

  useEffect(() => { publicApi.theme().then((r) => setState((s) => (r.theme === s.theme ? s : { ...s, theme: r.theme, version: r.version }))).catch(() => {}); }, [location.pathname]);

  useEffect(() => { document.documentElement.dataset.theme = state.theme; }, [state.theme]);

  /** Re-read bootstrap now (after the admin switch, so the admin sees the change without waiting for the poll). */
  const refresh = useCallback(() => publicApi.bootstrap().then((b) => setState({ theme: b.theme, version: b.themeVersion, bootstrap: b })), []);
  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
export const useIsChristmas = () => useContext(ThemeContext).theme === 'christmas';
