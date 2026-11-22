/**
 * Website-editor overrides at runtime.
 *  - Public visitors: the *published* document from GET /public/site-content (per locale), refreshed when the
 *    content version changes (it travels with the existing theme poll).
 *  - Editor preview iframe: the *draft* document, pushed by the editor (postMessage, same origin only). Drafts are
 *    never fetched by, nor visible to, visitors.
 * Resolution order for a text: theme-specific override → all-themes override → built-in default.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../services/http';
import { useTheme } from '../store/ThemeContext';
import { isEditorFrame, mark } from './markers';

const EMPTY = { text: { all: {}, regular: {}, christmas: {} }, images: {}, styles: {}, tokens: {} };
const Ctx = createContext(null);
const localeOf = (pathname) => (pathname === '/hy' || pathname.startsWith('/hy/') || pathname.startsWith('/admin') ? 'hy' : 'en');

/** Draft document (all locales) → the same per-locale shape the public endpoint returns. */
export function viewOf(doc, locale) {
  const text = { all: {}, regular: {}, christmas: {} };
  for (const [k, v] of Object.entries((doc && doc.text) || {})) {
    const [loc, scope, ...rest] = k.split('|');
    if (loc === locale && text[scope]) text[scope][rest.join('|')] = v;
  }
  const images = {};
  for (const [k, v] of Object.entries((doc && doc.images) || {})) {
    const alt = v[`alt_${locale}`];
    images[k] = { ...(v.src ? { src: v.src } : {}), ...(alt != null ? { alt } : {}) };
  }
  return { text, images, styles: (doc && doc.styles) || {}, tokens: (doc && doc.tokens) || {} };
}

export function SiteContentProvider({ children }) {
  const editor = useMemo(() => isEditorFrame(), []);
  const { pathname } = useLocation();
  const locale = localeOf(pathname);
  const { theme, contentVersion } = useTheme();
  const [published, setPublished] = useState(EMPTY);
  const [draftDoc, setDraftDoc] = useState(null);

  useEffect(() => {
    if (editor) return undefined;
    let alive = true;
    api.get('/public/site-content', { query: { locale } }).then((r) => { if (alive && r) setPublished(r); }).catch(() => {});
    return () => { alive = false; };
  }, [editor, locale, contentVersion]);

  useEffect(() => {
    if (!editor) return undefined;
    const onMsg = (e) => {
      if (e.origin !== window.location.origin || !e.data || e.data.source !== 'aop-editor') return;
      if (e.data.type === 'doc') setDraftDoc(e.data.doc);
    };
    window.addEventListener('message', onMsg);
    window.parent.postMessage({ source: 'aop-preview', type: 'ready' }, window.location.origin);
    return () => window.removeEventListener('message', onMsg);
  }, [editor]);

  const view = useMemo(() => (editor ? viewOf(draftDoc, locale) : published), [editor, draftDoc, locale, published]);
  const styled = useMemo(() => {
    const s = new Set();
    for (const k of Object.keys(view.styles || {})) { const t = k.split('|')[1]; if (t && t.startsWith('text:')) s.add(t.slice(5)); }
    return s;
  }, [view]);

  /** Override for a content key, or undefined. */
  const textOf = useCallback((key) => {
    const t = view.text;
    if (theme !== 'regular' && t[theme] && t[theme][key] != null) return t[theme][key];
    if (theme === 'regular' && t.regular && t.regular[key] != null) return t.regular[key];
    return t.all ? t.all[key] : undefined;
  }, [view, theme]);

  /** Resolve + mark one text: markers everywhere in the editor, only for styled keys on the public site. */
  const text = useCallback((key, def) => {
    const o = textOf(key);
    const v = o != null ? o : def;
    if (typeof v !== 'string') return v;
    return editor || styled.has(key) ? mark(key, v, def) : v;
  }, [textOf, editor, styled]);

  /** Marks an already-resolved string (used by i18n after {{vars}} substitution). */
  const decorate = useCallback((key, v, def) => (typeof v === 'string' && (editor || styled.has(key)) ? mark(key, v, def) : v), [editor, styled]);

  const value = useMemo(() => ({ editor, locale, theme, view, text, textOf, decorate }), [editor, locale, theme, view, text, textOf, decorate]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSiteContent = () => useContext(Ctx);

/** Fields of CMS JSON that are links/ids/media, not visible text: never marked or overridden as text. */
const NON_TEXT = /^(href|url|src|image|imageUrl|key|slug|id|n|icon|color|bg|tag|source|template|theme|images|updatedAt|createdAt|date|time|email|phone)$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T|$)/;

/**
 * Applies text overrides to a CMS JSON tree (homepage section content, CMS page body) under a stable prefix:
 * page.laboratory.process.steps.0.title, home.regular.hero.title …
 */
export function useContentTree(data, prefix) {
  const ctx = useSiteContent();
  const ref = useRef({});
  return useMemo(() => {
    if (!data || !ctx) return data;
    const walk = (node, path) => {
      if (typeof node === 'string') return ISO_DATE.test(node) ? node : ctx.text(path, node);
      if (Array.isArray(node)) return node.map((x, i) => walk(x, `${path}.${i}`));
      if (node && typeof node === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(node)) out[k] = NON_TEXT.test(k) && typeof v === 'string' ? v : walk(v, `${path}.${k}`);
        return out;
      }
      return node;
    };
    ref.current = walk(data, prefix);
    return ref.current;
  }, [data, prefix, ctx]);
}
