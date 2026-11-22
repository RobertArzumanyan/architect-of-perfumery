/* Browser-side stand-in for src/preload/preload.js used by the Playwright tests: exposes the SAME frozen
   window.aopDesktop API, backed by the harness's /__desktop/* endpoints instead of Electron IPC.
   Like the real preload it is only installed in the top frame (never in the editor's preview iframe). */
(() => {
  if (window.top !== window) return;
  const listeners = { connection: new Set(), session: new Set(), navigate: new Set(), refresh: new Set(), focus: new Set(), command: new Set() };
  const es = new EventSource('/__desktop/events');
  es.onmessage = (e) => { const { channel, payload } = JSON.parse(e.data); (listeners[channel] || []).forEach((cb) => { try { cb(channel === 'connection' ? payload : payload); } catch (err) { console.error(err); } }); };
  window.addEventListener('focus', () => listeners.focus.forEach((cb) => cb(Date.now())));
  const j = (u, o) => fetch(u, o).then((r) => r.json());
  const on = (ch) => (cb) => { listeners[ch].add(cb); return () => listeners[ch].delete(cb); };
  Object.defineProperty(window, 'aopDesktop', {
    value: Object.freeze({
      isDesktop: true,
      info: () => j('/__desktop/info'),
      getServer: () => j('/__desktop/server'),
      setServer: (url) => j('/__desktop/server', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: String(url || '').slice(0, 300) }) }),
      connection: () => j('/__desktop/connection'),
      retryConnection: () => j('/__desktop/retry'),
      notify: (title, body, route) => j('/__desktop/notify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, body, route }) }),
      openExternal: () => Promise.resolve(true),
      onConnection: on('connection'), onSession: on('session'), onNavigate: on('navigate'), onRefresh: on('refresh'), onFocus: on('focus'), onCommand: on('command'),
    }),
    writable: false, configurable: false,
  });
})();
