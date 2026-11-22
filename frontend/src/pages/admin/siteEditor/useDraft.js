/**
 * Editor draft state: the override document, undo/redo history and server persistence.
 *  - Every change is saved to the server draft (debounced, optimistic concurrency on `version`).
 *    Nothing is kept only in the browser; a reload restores the draft from the database.
 *  - A save that lost a race with another editor (409) stops autosaving and asks the user to reload.
 *  - Publishing first flushes the pending save, then creates an immutable revision on the server.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { adminApi } from '../../../services/endpoints';

const EMPTY = { v: 1, text: {}, images: {}, styles: {}, tokens: {} };
const clone = (d) => JSON.parse(JSON.stringify(d || EMPTY));
const COALESCE_MS = 900;
const SAVE_DELAY = 700;
const LIMIT = 200;

export function normalize(doc) {
  const d = { ...clone(EMPTY), ...clone(doc) };
  for (const k of ['text', 'images', 'styles']) if (!d[k] || typeof d[k] !== 'object') d[k] = {};
  if (!d.tokens || typeof d.tokens !== 'object') d.tokens = {};
  return d;
}

/* ---------- pure document mutators ---------- */
const prune = (obj) => { for (const [k, v] of Object.entries(obj)) if (v == null || v === '' || (typeof v === 'object' && !Object.keys(v).length)) delete obj[k]; return obj; };

export const ops = {
  setText: (d, locale, scope, key, value) => {
    const k = `${locale}|${scope}|${key}`;
    if (value == null) delete d.text[k]; else d.text[k] = String(value).slice(0, 5000);
  },
  setImage: (d, scope, id, patch) => {
    const k = `${scope}|${id}`;
    d.images[k] = prune({ ...(d.images[k] || {}), ...patch });
    if (!Object.keys(d.images[k]).length) delete d.images[k];
  },
  setStyle: (d, scope, target, prop, value) => {
    const k = `${scope}|${target}`;
    const s = { ...(d.styles[k] || {}) };
    if (value == null || value === '') delete s[prop]; else s[prop] = String(value).trim();
    if (Object.keys(s).length) d.styles[k] = s; else delete d.styles[k];
  },
  clearStyles: (d, scope, target) => { delete d.styles[`${scope}|${target}`]; },
  setToken: (d, scope, name, value) => {
    const set = { ...(d.tokens[scope] || {}) };
    if (value == null || value === '') delete set[name]; else set[name] = String(value).trim();
    if (Object.keys(set).length) d.tokens[scope] = set; else delete d.tokens[scope];
  },
};

export function useDraft() {
  const [st, setSt] = useState({ loading: true, error: null, doc: normalize(null), version: 0, meta: null, saveState: 'saved', saveError: null, conflict: false });
  const stRef = useRef(st); stRef.current = st;
  const hist = useRef({ past: [], future: [], lastGroup: null, lastAt: 0 });
  const [, bump] = useState(0);
  const timer = useRef(0);
  const inflight = useRef(null);
  const pending = useRef(false);

  const load = useCallback(async () => {
    setSt((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await adminApi.get('/site-editor/draft');
      hist.current = { past: [], future: [], lastGroup: null, lastAt: 0 };
      setSt({ loading: false, error: null, doc: normalize(r.document), version: r.version, meta: r, saveState: 'saved', saveError: null, conflict: false });
    } catch (e) {
      setSt((s) => ({ ...s, loading: false, error: e }));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (inflight.current) { pending.current = true; return inflight.current; }
    const s = stRef.current;
    if (s.conflict || s.saveState === 'saved') return undefined;
    const doc = s.doc;
    setSt((x) => ({ ...x, saveState: 'saving', saveError: null }));
    inflight.current = (async () => {
      try {
        const r = await adminApi.put('/site-editor/draft', { document: doc, version: s.version });
        setSt((x) => ({ ...x, version: r.version, saveState: x.doc === doc ? 'saved' : 'dirty', meta: { ...(x.meta || {}), dirty: true, updatedAt: r.updatedAt } }));
      } catch (e) {
        if (e.status === 409) setSt((x) => ({ ...x, conflict: true, saveState: 'error', saveError: e }));
        else setSt((x) => ({ ...x, saveState: 'error', saveError: e }));
        throw e;
      } finally {
        inflight.current = null;
      }
      if (pending.current) { pending.current = false; await save(); }
    })();
    return inflight.current.catch(() => {});
  }, []);

  const schedule = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(() => { save(); }, SAVE_DELAY); }, [save]);

  /** Apply a change. Changes with the same `group` within a short window form one undo step (e.g. typing). */
  const change = useCallback((fn, group) => {
    const cur = stRef.current;
    if (cur.conflict) return;
    const next = normalize(cur.doc);
    fn(next);
    if (JSON.stringify(next) === JSON.stringify(cur.doc)) return;
    const h = hist.current; const now = Date.now();
    if (!(group && group === h.lastGroup && now - h.lastAt < COALESCE_MS)) {
      h.past.push(cur.doc); if (h.past.length > LIMIT) h.past.shift();
    }
    h.future = []; h.lastGroup = group || null; h.lastAt = now;
    setSt((x) => ({ ...x, doc: next, saveState: 'dirty' }));
    bump((n) => n + 1);
    schedule();
  }, [schedule]);

  const undo = useCallback(() => {
    const h = hist.current; if (!h.past.length || stRef.current.conflict) return;
    h.future.push(stRef.current.doc); const prev = h.past.pop(); h.lastGroup = null;
    setSt((x) => ({ ...x, doc: prev, saveState: 'dirty' })); bump((n) => n + 1); schedule();
  }, [schedule]);
  const redo = useCallback(() => {
    const h = hist.current; if (!h.future.length || stRef.current.conflict) return;
    h.past.push(stRef.current.doc); const nx = h.future.pop(); h.lastGroup = null;
    setSt((x) => ({ ...x, doc: nx, saveState: 'dirty' })); bump((n) => n + 1); schedule();
  }, [schedule]);

  const publish = useCallback(async (note) => {
    await save();
    if (stRef.current.saveState === 'error') throw stRef.current.saveError || new Error('save failed');
    const r = await adminApi.post('/site-editor/publish', note ? { note } : {});
    const d = await adminApi.get('/site-editor/draft');
    setSt((x) => ({ ...x, version: d.version, meta: d }));
    return r;
  }, [save]);

  const discard = useCallback(async () => {
    clearTimeout(timer.current);
    if (inflight.current) await inflight.current.catch(() => {});
    await adminApi.post('/site-editor/discard', {});
    await load();
  }, [load]);

  const restore = useCallback(async (id, andPublish) => {
    clearTimeout(timer.current);
    if (inflight.current) await inflight.current.catch(() => {});
    const r = await adminApi.post(`/site-editor/revisions/${id}/restore`, { publish: !!andPublish });
    await load();
    return r;
  }, [load]);

  /* Flush on tab close (best effort) and warn about unsaved changes. */
  useEffect(() => {
    const onUnload = (e) => { if (stRef.current.saveState === 'dirty' || stRef.current.saveState === 'saving') { save(); e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', onUnload);
    return () => { window.removeEventListener('beforeunload', onUnload); clearTimeout(timer.current); };
  }, [save]);

  return {
    ...st, change, undo, redo, save, publish, discard, restore, reload: load,
    canUndo: hist.current.past.length > 0, canRedo: hist.current.future.length > 0,
  };
}
