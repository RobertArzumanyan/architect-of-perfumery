/**
 * Stable element identifiers for the Website Editor.
 *
 * A text produced by t('booking.submit') or by a CMS field is tagged with an *invisible* marker that encodes the
 * index of its content key in a registry ("⁣" + base-4 digits as zero-width characters + "⁤"). The DOM layer
 * (effects.js) strips the marker right after render and puts data-cms-key="booking.submit" on the element.
 * Identification therefore never depends on DOM selectors or on matching visible text.
 *
 * Markers are only emitted (a) inside the authorised editor preview, for every key, and (b) on the public site,
 * only for keys that have a published style override (so their element can be styled).
 */
const START = '⁣'; const END = '⁤';
const DIGITS = ['​', '‌', '‍', '⁠'];
const RE = /⁣([​‌‍⁠]+)⁤/g;

const registry = []; const index = new Map(); const defaults = new Map();

function encode(n) { let s = ''; do { s = DIGITS[n % 4] + s; n = Math.floor(n / 4); } while (n > 0); return START + s + END; }
function decode(s) { let n = 0; for (const ch of s) n = n * 4 + DIGITS.indexOf(ch); return n; }

/** Appends the marker for `key` to `value`; remembers the built-in default (for "reset" in the editor). */
export function mark(key, value, def) {
  if (value == null || value === '') return value;
  let i = index.get(key);
  if (i === undefined) { i = registry.length; registry.push(key); index.set(key, i); }
  if (def !== undefined) defaults.set(key, def);
  return `${value}${encode(i)}`;
}

/** Finds marker keys in a string → [keys], and the clean string. */
export function readMarkers(s) {
  const keys = [];
  if (!s || s.indexOf(START) < 0) return { keys, text: s };
  const text = s.replace(RE, (_, d) => { const k = registry[decode(d)]; if (k) keys.push(k); return ''; });
  return { keys, text };
}
export const hasMarker = (s) => typeof s === 'string' && s.indexOf(START) >= 0;
export const stripMarkers = (s) => (typeof s === 'string' ? s.replace(RE, '') : s);
export const defaultOf = (key) => defaults.get(key);

/**
 * Stable image identity: the asset's source file name without the build hash
 * (/assets/lab-Bq3x9AZc.jpg → "lab.jpg"); media-library and CMS URLs keep their path ("/uploads/2026-11/….webp").
 */
export function assetIdOf(url) {
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return null;
  let path;
  try { path = new URL(url, window.location.origin).pathname; } catch { return null; }
  if (path.startsWith('/uploads/')) return path;
  const base = path.split('/').pop();
  if (!/\.(png|jpe?g|webp|svg|gif|avif)$/i.test(base)) return null;
  return base.replace(/-[A-Za-z0-9_-]{8}(?=\.[A-Za-z0-9]+$)/, '');
}

/** True inside the editor's preview iframe (same-origin parent that opened us with ?__editor). */
export function isEditorFrame() {
  if (typeof window === 'undefined' || window.self === window.top) return false;
  try { if (window.parent.location.origin !== window.location.origin) return false; } catch { return false; }
  try {
    if (new URLSearchParams(window.location.search).has('__editor')) window.name = 'aop-editor-preview';
  } catch { /* ignore */ }
  return window.name === 'aop-editor-preview';
}
