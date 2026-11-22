'use strict';
/**
 * The ONLY bridge between the admin UI and the operating system. Runs sandboxed with context isolation:
 * the page gets a frozen object with a handful of narrow functions — no Node.js, no raw ipcRenderer,
 * no file-system access, no session token. Every call is validated again in the main process.
 * (The website preview iframe inside the Visual Editor does not get this object: preloads run in the top frame only.)
 */
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = new Set(['connection', 'session', 'navigate', 'refresh', 'focus', 'command']);
function on(channel) {
  return (cb) => {
    if (!EVENTS.has(channel) || typeof cb !== 'function') return () => {};
    const h = (_event, payload) => { try { cb(payload); } catch (e) { console.error(e); } };
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  };
}

contextBridge.exposeInMainWorld('aopDesktop', Object.freeze({
  isDesktop: true,
  info: () => ipcRenderer.invoke('app:info'),
  getServer: () => ipcRenderer.invoke('server:get'),
  setServer: (url) => ipcRenderer.invoke('server:set', String(url || '').slice(0, 300)),
  connection: () => ipcRenderer.invoke('connection:get'),
  retryConnection: () => ipcRenderer.invoke('connection:retry'),
  notify: (title, body, route) => ipcRenderer.invoke('notify', { title: String(title || ''), body: String(body || ''), route: typeof route === 'string' ? route : undefined }),
  openExternal: (url) => ipcRenderer.invoke('open-external', String(url || '')),
  onConnection: on('connection'),
  onSession: on('session'),
  onNavigate: on('navigate'),
  onRefresh: on('refresh'),
  onFocus: on('focus'),
  onCommand: on('command'),
}));
