'use strict';
/**
 * Backend connectivity monitor → the status indicator and automatic reconnection.
 *
 *  - Pings GET <server>/api/v1/public/theme — a cheap public endpoint that exists behind the production nginx
 *    (which only proxies /api and /uploads to the API) — every 20 s when online, every 3–30 s with back-off when offline.
 *    The answer must be JSON: an HTML page (captive portal, wrong address) does not count as "online".
 *  - Every forwarded API call also reports success/failure (proxy.js), so a lost connection is noticed at once.
 *  - State changes are pushed to the UI; on "online" again the UI re-validates the session and reloads its data.
 */
const PING_PATH = '/api/v1/public/theme';

function createConnectionMonitor({ getServer, fetchImpl, onChange, onlineEveryMs = 20_000, offlineMinMs = 3_000, offlineMaxMs = 30_000, timeoutMs = 6_000 }) {
  let state = getServer() ? 'connecting' : 'unconfigured';
  let lastError = null;
  let since = Date.now();
  let failures = 0;
  let timer = null;
  let stopped = false;
  let checking = null;

  const snapshot = () => ({ state, server: getServer() || null, since, lastError, failures });
  function set(next, err) {
    lastError = err ? String((err && err.message) || err).slice(0, 200) : null;
    if (next === state) return;
    state = next; since = Date.now();
    onChange(snapshot());
  }
  function schedule() {
    clearTimeout(timer);
    if (stopped) return;
    const delay = state === 'online' ? onlineEveryMs : Math.min(offlineMaxMs, offlineMinMs * 2 ** Math.min(failures, 4));
    timer = setTimeout(() => { check(); }, delay);
    if (timer.unref) timer.unref();
  }
  async function check() {
    if (checking) return checking;
    const server = getServer();
    if (!server) { set('unconfigured'); schedule(); return snapshot(); }
    checking = (async () => {
      try {
        const res = await fetchImpl(new URL(PING_PATH, server).toString(), { method: 'GET', headers: { 'x-client': 'desktop' }, signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
        const isJson = /application\/json/.test(res.headers.get('content-type') || '');
        if (res.ok && !isJson) throw new Error('The address does not answer like the Architect of Perfumery API');
        if (!res.ok && res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status}`);
        failures = 0;
        // 5xx: the API answers but is unhealthy (e.g. database down) → "degraded"; 429: rate-limited but reachable
        set(res.ok || res.status === 429 ? 'online' : 'degraded', res.ok ? null : `HTTP ${res.status}`);
      } catch (err) {
        failures += 1;
        set('offline', err);
      } finally {
        checking = null;
        schedule();
      }
      return snapshot();
    })();
    return checking;
  }

  return {
    start() { stopped = false; check(); },
    stop() { stopped = true; clearTimeout(timer); },
    check,
    retryNow() { failures = 0; return check(); },
    get: snapshot,
    /** Called by the proxy after each real API call. */
    report(ok, err) {
      if (ok) { if (state !== 'online' && state !== 'degraded') { failures = 0; set('online'); schedule(); } }
      else if (state !== 'offline') { failures = 1; set('offline', err); schedule(); }
    },
    serverChanged() { failures = 0; set(getServer() ? 'connecting' : 'unconfigured'); check(); },
  };
}

module.exports = { createConnectionMonitor, PING_PATH };
