'use strict';
/**
 * Architect of Perfumery — Windows Desktop Admin (Electron main process).
 *
 * ONE backend, ONE database, TWO admin interfaces: this app renders the same React Admin Panel build as the web
 * (bundled locally, served from app://admin) and talks to the same Backend API. It has no database access and no
 * business logic of its own. Security model (Electron security checklist):
 *  - contextIsolation, sandbox, no nodeIntegration, webSecurity on, no <webview>, no remote module;
 *  - a tiny, validated preload API (src/preload/preload.js); every IPC call checks the sender;
 *  - navigation and new windows restricted to app://admin; other links open in the system browser (https only);
 *  - all permission requests denied except notifications;
 *  - the session token stays in this process, encrypted at rest with OS credential protection (safeStorage/DPAPI);
 *  - HTTPS required for remote servers; certificate validation is never disabled.
 */
const path = require('path');
const {
  app, BrowserWindow, Menu, Notification, dialog, ipcMain, net, protocol, safeStorage, session, shell,
} = require('electron');
const { createAppHandler } = require('./proxy');
const { createTokenStore } = require('./tokenStore');
const { createSettings } = require('./settings');
const { createConnectionMonitor } = require('./connection');
const sec = require('./security');

const IS_DEV = process.argv.includes('--dev') || process.env.AOP_DESKTOP_DEV === '1';
const APP_ID = 'am.architectofperfumery.admin';
const ROOT = path.join(__dirname, '..', '..');
const RENDERER = app.isPackaged ? path.join(process.resourcesPath, 'renderer') : path.join(ROOT, 'renderer');
const ICON = path.join(ROOT, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const DEFAULT_SERVER = process.env.AOP_SERVER_URL || require(path.join(ROOT, 'package.json')).aopDefaultServer || '';

protocol.registerSchemesAsPrivileged([{
  scheme: sec.APP_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false, stream: true, codeCache: true },
}]);

if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId(APP_ID); // Windows toast notifications are attributed to this id

let mainWindow = null;
let splash = null;
let settings;
let tokens;
let monitor;

/* ------------------------------------------------------------------ helpers */
const server = () => settings.get('server') || null;
const send = (channel, payload) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload); };
const fromApp = (event) => {
  const frame = event.senderFrame;
  return !!(mainWindow && event.sender === mainWindow.webContents && frame && frame === mainWindow.webContents.mainFrame && sec.isAppUrl(frame.url));
};
function openExternal(url) {
  const target = sec.externalUrlFor(url, server());
  if (target) shell.openExternal(target);
}
function navigate(route) { if (sec.isAllowedRoute(route)) { send('navigate', route); showMain(); } }
function showMain() { if (!mainWindow) return; if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); }

/* ------------------------------------------------------------------ windows */
function createSplash() {
  splash = new BrowserWindow({
    width: 440, height: 300, frame: false, resizable: false, movable: true, show: true, center: true, skipTaskbar: false,
    backgroundColor: '#13241f', icon: ICON, title: 'Architect of Perfumery Admin',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false },
  });
  splash.loadFile(path.join(__dirname, '..', 'splash', 'splash.html'));
  splash.on('closed', () => { splash = null; });
}

function createMainWindow() {
  const b = settings.get('bounds') || {};
  mainWindow = new BrowserWindow({
    width: b.width || 1440, height: b.height || 900, x: b.x, y: b.y, minWidth: 1024, minHeight: 640,
    show: false, backgroundColor: '#f6f4ef', title: 'Architect of Perfumery — Admin', icon: ICON, autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, nodeIntegrationInSubFrames: false,
      webSecurity: true, allowRunningInsecureContent: false, webviewTag: false, spellcheck: true,
      devTools: IS_DEV,
    },
  });
  if (settings.get('maximized')) mainWindow.maximize();

  const saveBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    settings.set('maximized', mainWindow.isMaximized());
    if (!mainWindow.isMaximized() && !mainWindow.isMinimized()) settings.set('bounds', mainWindow.getBounds());
  };
  mainWindow.on('resize', saveBounds);
  mainWindow.on('move', saveBounds);
  mainWindow.on('close', () => { saveBounds(); settings.flush(); });
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (splash) setTimeout(() => { if (splash) splash.close(); }, 250);
  });
  mainWindow.on('focus', () => send('focus', Date.now()));

  const wc = mainWindow.webContents;
  wc.on('render-process-gone', async (_e, details) => {
    if (details.reason === 'clean-exit') return;
    const { response } = await dialog.showMessageBox({ type: 'error', title: 'Architect of Perfumery', message: 'Ծրագրի պատուհանը անսպասելիորեն փակվեց։', detail: `Պատճառ՝ ${details.reason}`, buttons: ['Վերբեռնել', 'Փակել'] });
    if (response === 0 && mainWindow) mainWindow.reload(); else app.quit();
  });
  wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => { if (isMainFrame && code !== -3) console.error('load failed', code, desc, url); });

  mainWindow.loadURL(`${sec.APP_ORIGIN}/admin`);
}

/* ------------------------------------------------------------------ security hooks for every web contents */
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-navigate', (event, url) => { if (!sec.isAppUrl(url)) { event.preventDefault(); openExternal(url); } });
  contents.on('will-frame-navigate', (event) => { if (!sec.isAppUrl(event.url) && event.url !== 'about:blank') event.preventDefault(); });
  contents.on('will-redirect', (event, url) => { if (!sec.isAppUrl(url)) event.preventDefault(); });
  contents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  contents.on('will-attach-webview', (event) => event.preventDefault());
});

/* ------------------------------------------------------------------ menu & shortcuts */
function buildMenu() {
  const go = (route) => () => navigate(route);
  const template = [
    {
      label: 'Ֆայլ',
      submenu: [
        { label: 'Թարմացնել տվյալները', accelerator: 'F5', click: () => send('refresh', Date.now()) },
        { label: 'Թարմացնել տվյալները', accelerator: 'CmdOrCtrl+R', visible: false, click: () => send('refresh', Date.now()) },
        { label: 'Վերաբեռնել պատուհանը', accelerator: 'CmdOrCtrl+Shift+R', click: () => mainWindow && mainWindow.reload() },
        { type: 'separator' },
        { label: 'Սերվերի կարգավորում…', click: go('/desktop/login?settings=1') },
        { label: 'Ելք հաշվից', accelerator: 'CmdOrCtrl+Shift+L', click: () => send('command', 'logout') },
        { type: 'separator' },
        { role: 'quit', label: 'Ելք', accelerator: 'CmdOrCtrl+Q' },
      ],
    },
    { label: 'Խմբագրել', submenu: [{ role: 'undo', label: 'Հետարկել' }, { role: 'redo', label: 'Կրկնել' }, { type: 'separator' }, { role: 'cut', label: 'Կտրել' }, { role: 'copy', label: 'Պատճենել' }, { role: 'paste', label: 'Տեղադրել' }, { role: 'selectAll', label: 'Ընտրել բոլորը' }] },
    {
      label: 'Անցնել',
      submenu: [
        { label: 'Վահանակ', accelerator: 'CmdOrCtrl+1', click: go('/admin') },
        { label: 'Պատվերներ', accelerator: 'CmdOrCtrl+2', click: go('/admin/orders') },
        { label: 'Ապրանքներ', accelerator: 'CmdOrCtrl+3', click: go('/admin/products') },
        { label: 'Ամրագրումներ', accelerator: 'CmdOrCtrl+4', click: go('/admin/bookings') },
        { label: 'Հաճախորդներ', accelerator: 'CmdOrCtrl+5', click: go('/admin/customers') },
        { label: 'Կայքի խմբագրիչ', accelerator: 'CmdOrCtrl+6', click: go('/admin/site-editor') },
        { label: 'Մեդիա գրադարան', accelerator: 'CmdOrCtrl+7', click: go('/admin/media') },
        { label: 'Կարգավորումներ', accelerator: 'CmdOrCtrl+8', click: go('/admin/settings') },
        { type: 'separator' },
        { label: 'Հետ', accelerator: 'Alt+Left', click: () => mainWindow && mainWindow.webContents.navigationHistory.canGoBack() && mainWindow.webContents.navigationHistory.goBack() },
        { label: 'Առաջ', accelerator: 'Alt+Right', click: () => mainWindow && mainWindow.webContents.navigationHistory.canGoForward() && mainWindow.webContents.navigationHistory.goForward() },
      ],
    },
    {
      label: 'Տեսք',
      submenu: [
        { role: 'zoomIn', label: 'Մեծացնել' }, { role: 'zoomOut', label: 'Փոքրացնել' }, { role: 'resetZoom', label: 'Իրական չափ' },
        { type: 'separator' }, { role: 'togglefullscreen', label: 'Լիէկրան' },
        ...(IS_DEV ? [{ type: 'separator' }, { role: 'toggleDevTools' }] : []),
      ],
    },
    { label: 'Պատուհան', submenu: [{ role: 'minimize', label: 'Փոքրացնել' }, { role: 'zoom', label: 'Մեծացնել' }, { role: 'close', label: 'Փակել' }] },
    {
      label: 'Օգնություն',
      submenu: [
        { label: 'Բացել կայքը բրաուզերում', click: () => server() && shell.openExternal(server()) },
        { label: 'Ծրագրի մասին', click: () => dialog.showMessageBox(mainWindow, { type: 'info', title: 'Architect of Perfumery Admin', message: `Architect of Perfumery Admin ${app.getVersion()}`, detail: `Սերվեր՝ ${server() || '—'}\nElectron ${process.versions.electron} · Chromium ${process.versions.chrome}\nՍեսիայի պահպանում՝ ${tokens.persistent() ? 'գաղտնագրված (Windows DPAPI)' : 'միայն հիշողության մեջ'}` }) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ------------------------------------------------------------------ IPC (validated) */
function registerIpc() {
  const handle = (channel, fn) => ipcMain.handle(channel, (event, ...args) => {
    if (!fromApp(event)) throw new Error('forbidden');
    return fn(...args);
  });
  handle('app:info', () => ({
    version: app.getVersion(), platform: process.platform, server: server(),
    secureStorage: tokens.persistent(), dev: IS_DEV,
  }));
  handle('server:get', () => server());
  handle('server:set', (url) => {
    let origin;
    try { origin = sec.normalizeServerUrl(url); } catch (e) { return { ok: false, code: e.code || 'SERVER_INVALID', message: e.message }; }
    if (origin !== server()) {
      tokens.clear();          // a session belongs to the server that issued it
      settings.set('server', origin); settings.flush();
      monitor.serverChanged();
      send('session', 'logout');
    }
    return { ok: true, server: origin };
  });
  handle('connection:get', () => monitor.get());
  handle('connection:retry', () => monitor.retryNow());
  handle('notify', (payload) => {
    const n = sec.sanitizeNotification(payload);
    if (!n || !Notification.isSupported()) return false;
    const note = new Notification({ title: n.title, body: n.body, icon: ICON, silent: false });
    note.on('click', () => { if (n.route) navigate(n.route); else showMain(); });
    note.show();
    return true;
  });
  handle('open-external', (url) => { openExternal(String(url)); return true; });
}

/* ------------------------------------------------------------------ downloads (CSV exports etc.) */
function registerDownloads(ses) {
  ses.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ title: 'Պահպանել ֆայլը', defaultPath: path.join(app.getPath('downloads'), item.getFilename()) });
    item.once('done', (_ev, state) => {
      if (state !== 'completed') return;
      const file = item.getSavePath();
      const n = new Notification({ title: 'Ֆայլը պահպանված է', body: path.basename(file), icon: ICON });
      n.on('click', () => shell.showItemInFolder(file));
      n.show();
    });
  });
}

/* ------------------------------------------------------------------ app lifecycle */
app.on('second-instance', () => showMain());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (!mainWindow) createMainWindow(); });

app.whenReady().then(() => {
  settings = createSettings(path.join(app.getPath('userData'), 'settings.json'), { server: DEFAULT_SERVER ? (() => { try { return sec.normalizeServerUrl(DEFAULT_SERVER); } catch { return ''; } })() : '' });
  tokens = createTokenStore({
    file: path.join(app.getPath('userData'), 'session.bin'),
    crypto: {
      isAvailable: () => safeStorage.isEncryptionAvailable(),
      encrypt: (s) => safeStorage.encryptString(s),
      decrypt: (b) => safeStorage.decryptString(b),
    },
  });
  monitor = createConnectionMonitor({ getServer: server, fetchImpl: (u, o) => net.fetch(u, { ...o, credentials: 'omit' }), onChange: (s) => send('connection', s) });

  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, permission, cb, details) => cb(permission === 'notifications' && sec.isAppUrl(details.requestingUrl || wc.getURL())));
  ses.setPermissionCheckHandler((_wc, permission, origin) => permission === 'notifications' && origin === sec.APP_ORIGIN);
  registerDownloads(ses);

  const handler = createAppHandler({
    rendererRoot: RENDERER, getServer: server, tokens,
    fetchImpl: (u, o) => net.fetch(u, { ...o, credentials: 'omit', bypassCustomProtocolHandlers: true }), // no cookie jar: bearer only
    onNetwork: (ok, err) => monitor.report(ok, err),
    onSession: (kind) => send('session', kind),
    userAgent: `ArchitectOfPerfumeryAdmin/${app.getVersion()} (${process.platform})`,
  });
  protocol.handle(sec.APP_SCHEME, handler);

  registerIpc();
  buildMenu();
  createSplash();
  createMainWindow();
  monitor.start();
});

app.on('before-quit', () => { if (settings) settings.flush(); if (monitor) monitor.stop(); });

