'use strict';
/**
 * Session token storage for the desktop app.
 *
 * The token is an opaque server session id (the password is never stored). It is kept:
 *  - in memory of the main process (the renderer never receives it — see proxy.js), and
 *  - on disk only encrypted with the operating system's credential protection (Electron safeStorage →
 *    Windows DPAPI, macOS Keychain, libsecret on Linux). When OS encryption is unavailable the token is
 *    NOT written to disk at all; the administrator then simply signs in again after a restart.
 */
const fs = require('fs');
const path = require('path');

function createTokenStore({ file, crypto }) {
  let token = null;
  let loaded = false;
  const canPersist = () => { try { return !!(crypto && crypto.isAvailable()); } catch { return false; } };

  function load() {
    loaded = true;
    if (!canPersist()) return;
    try {
      const buf = fs.readFileSync(file);
      const t = crypto.decrypt(buf);
      token = typeof t === 'string' && /^[A-Za-z0-9_-]{16,200}$/.test(t) ? t : null;
    } catch { token = null; }
  }

  return {
    get() { if (!loaded) load(); return token; },
    persistent: canPersist,
    set(t) {
      if (typeof t !== 'string' || !/^[A-Za-z0-9_-]{16,200}$/.test(t)) throw new Error('invalid session token');
      token = t; loaded = true;
      if (!canPersist()) return false;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, crypto.encrypt(t), { mode: 0o600 });
      fs.renameSync(tmp, file);
      return true;
    },
    clear() {
      token = null; loaded = true;
      try { fs.unlinkSync(file); } catch { /* not there */ }
    },
  };
}

module.exports = { createTokenStore };
