/**
 * The single HTTP client for the web app. Mirrors the API contract (docs/api/README.md):
 * cookie session + CSRF header on writes, X-Locale, Idempotency-Key for creating calls,
 * and errors normalised to ApiError { status, code, message, details }.
 */
const BASE = (import.meta.env?.VITE_API_URL || '') + '/api/v1';

let csrfToken = null;
let locale = 'en';
export const setCsrfToken = (t) => { csrfToken = t; };
export const setRequestLocale = (l) => { locale = l; };

export class ApiError extends Error {
  constructor(status, body) {
    const e = (body && body.error) || {};
    super(e.message || `HTTP ${status}`);
    this.status = status;
    this.code = e.code || 'NETWORK_ERROR';
    this.details = e.details;
    this.requestId = e.request_id;
  }
}

export const newIdempotencyKey = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));

export async function request(method, path, { body, query, idempotencyKey, signal, raw } = {}) {
  const url = new URL(BASE + path, window.location.origin);
  if (query) for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
    url.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const headers = { 'X-Locale': locale };
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  let res;
  try {
    res = await fetch(url, { method, headers, credentials: 'include', signal, body: body === undefined ? undefined : (isForm ? body : JSON.stringify(body)) });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, { error: { code: 'NETWORK_ERROR', message: 'Network error' } });
  }
  if (raw) return res;
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  get: (p, o) => request('GET', p, o),
  post: (p, body, o) => request('POST', p, { ...o, body }),
  patch: (p, body, o) => request('PATCH', p, { ...o, body }),
  put: (p, body, o) => request('PUT', p, { ...o, body }),
  del: (p, o) => request('DELETE', p, o),
};
