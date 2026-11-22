/**
 * First-party i18n (ADR-002). English is the default; Armenian lives under the /hy URL prefix
 * (Phase 2 §F). Keys may have a theme-specific variant "key@christmas" that wins in Christmas Mode.
 */
import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import en from './locales/en.json';
import hy from './locales/hy.json';
import { setRequestLocale } from '../services/http';
import { useSiteContent } from '../cms/SiteContent';

const DICTS = { en, hy };
export const LOCALES = ['en', 'hy'];
const STORAGE_KEY = 'aop_locale';
const I18nContext = createContext(null);

/** /hy… = Armenian storefront; the admin (Figma 90–B1) is Armenian-only, so /admin… is 'hy' too. */
export function localeFromPath(pathname) { return pathname === '/hy' || pathname.startsWith('/hy/') || pathname.startsWith('/admin') ? 'hy' : 'en'; }
export function stripLocale(pathname) { return pathname.replace(/^\/hy(?=\/|$)/, '') || '/'; }

export function I18nProvider({ theme = 'regular', children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const locale = localeFromPath(location.pathname);

  // Remembered preference applies only when the URL carries no explicit choice (first visit of a session on "/").
  useEffect(() => {
    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch { /* storage unavailable */ }
    if (saved === 'hy' && locale === 'en' && !sessionStorage.getItem('aop_locale_checked')) {
      navigate(`/hy${location.pathname === '/' ? '' : location.pathname}${location.search}`, { replace: true });
    }
    try { sessionStorage.setItem('aop_locale_checked', '1'); } catch { /* ignore */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Set during render (not in an effect): child effects run before parent effects, so page data requests
  // started on first render must already carry the right X-Locale.
  setRequestLocale(locale);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);

  // Website-editor overrides (published for visitors, draft inside the editor preview) win over the built-in copy.
  const content = useSiteContent();
  const t = useCallback((key, vars) => {
    const dict = DICTS[locale];
    const def = (theme === 'christmas' && dict[`${key}@christmas`]) || dict[key] || DICTS.en[key] || key;
    const o = content ? content.textOf(key) : undefined;
    let s = o != null ? o : def;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{{${k}}}`, String(v));
    return content ? content.decorate(key, s, def) : s;
  }, [locale, theme, content]);

  /** Localised internal href: "/shop" → "/hy/shop" in Armenian. */
  const href = useCallback((path) => (locale === 'hy' ? `/hy${path === '/' ? '' : path}` : path), [locale]);

  const switchTo = useCallback((next) => {
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
    const base = stripLocale(location.pathname);
    navigate(`${next === 'hy' ? `/hy${base === '/' ? '' : base}` : base}${location.search}`);
  }, [location.pathname, location.search, navigate]);

  const value = useMemo(() => ({ locale, t, href, switchTo }), [locale, t, href, switchTo]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);

/** Content from the API arrives already localised; this picks a field from { en, hy } objects when needed. */
export const pick = (obj, locale) => (obj && typeof obj === 'object' && ('en' in obj || 'hy' in obj) ? obj[locale] ?? obj.en : obj);
