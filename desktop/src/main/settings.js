'use strict';
/** Small JSON settings file in the user's profile (server address, window position). No secrets here. */
const fs = require('fs');
const path = require('path');

function createSettings(file, defaults = {}) {
  let data = { ...defaults };
  try { data = { ...defaults, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* first run */ }
  let timer = null;
  const flush = () => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2));
      fs.renameSync(`${file}.tmp`, file);
    } catch { /* read-only profile: keep in memory */ }
  };
  return {
    get: (k) => data[k],
    set(k, v) { data[k] = v; clearTimeout(timer); timer = setTimeout(flush, 300); },
    flush() { clearTimeout(timer); flush(); },
  };
}

module.exports = { createSettings };
