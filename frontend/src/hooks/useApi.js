/**
 * Minimal server-state hooks (ADR-002): cache by key, de-duplicate in-flight requests,
 * invalidate by key prefix, optional refetch on window focus.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

const cache = new Map();      // key → { data, error, at }
const inflight = new Map();   // key → Promise
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());

export function invalidate(prefix) {
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k);
  emit();
}
/**
 * Stale-while-revalidate refresh of every cached key with the prefix: mounted queries reload in the background while
 * still showing their current data (open forms and dialogs are not unmounted, unlike invalidate()); unmounted entries
 * are only marked stale so they reload on next use. Used by the desktop app on reconnect / F5 / window focus.
 */
const active = new Map(); // key → Set of fetcher refs of mounted useApi() hooks
export function revalidate(prefix = '') {
  for (const [k, entry] of cache) if (k.startsWith(prefix)) entry.at = 0;
  for (const [k, refs] of active) {
    if (!k.startsWith(prefix) || !refs.size) continue;
    const ref = refs.values().next().value;
    load(k, () => ref.current()).catch(() => {});
  }
}
export function setCache(key, data) { cache.set(key, { data, error: null, at: Date.now() }); emit(); }

function load(key, fetcher) {
  if (inflight.has(key)) return inflight.get(key);
  const p = fetcher()
    .then((data) => { cache.set(key, { data, error: null, at: Date.now() }); return data; })
    .catch((error) => { cache.set(key, { data: cache.get(key)?.data, error, at: Date.now() }); throw error; })
    .finally(() => { inflight.delete(key); emit(); });
  inflight.set(key, p);
  emit();
  return p;
}

/** useApi(key | null, fetcher, { refetchOnFocus, staleMs }) → { data, error, loading, refetch } */
export function useApi(key, fetcher, { refetchOnFocus = false, staleMs = 30_000 } = {}) {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const snap = useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => (key ? cache.get(key) : undefined),
  );
  const loading = key ? inflight.has(key) && !snap?.data : false;

  // Fetch when the key changes or its cache entry disappears (invalidate). Not on every new snapshot:
  // with staleMs 0 that would refetch forever.
  const present = !!snap;
  useEffect(() => {
    if (!key) return undefined;
    if (!active.has(key)) active.set(key, new Set());
    active.get(key).add(fetcherRef);
    return () => { const set = active.get(key); if (set) { set.delete(fetcherRef); if (!set.size) active.delete(key); } };
  }, [key]);
  useEffect(() => {
    if (!key) return;
    const entry = cache.get(key);
    if (!entry || Date.now() - entry.at > staleMs) load(key, () => fetcherRef.current()).catch(() => {});
  }, [key, staleMs, present]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!key || !refetchOnFocus) return undefined;
    const onFocus = () => load(key, () => fetcherRef.current()).catch(() => {});
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [key, refetchOnFocus]);

  const refetch = useCallback(() => (key ? load(key, () => fetcherRef.current()) : Promise.resolve()), [key]);
  return { data: snap?.data, error: snap?.error || null, loading: loading || (!!key && !snap), refetch };
}

/** useMutation(fn, { onSuccess, invalidate: ['prefix'] }) → { mutate, loading, error, reset } */
export function useMutation(fn, opts = {}) {
  const [state, setState] = useState({ loading: false, error: null });
  const mutate = useCallback(async (...args) => {
    setState({ loading: true, error: null });
    try {
      const out = await fn(...args);
      (opts.invalidate || []).forEach(invalidate);
      setState({ loading: false, error: null });
      if (opts.onSuccess) opts.onSuccess(out, ...args);
      return out;
    } catch (error) {
      setState({ loading: false, error });
      if (opts.onError) opts.onError(error);
      throw error;
    }
  }, [fn, opts]);
  return { mutate, ...state, reset: () => setState({ loading: false, error: null }) };
}
