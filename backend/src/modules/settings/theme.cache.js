'use strict';
/**
 * In-process cache of the global theme (Phase 2 §E). Refreshed on LISTEN theme_changed from any
 * instance, and at most every 10 s as a safety net. Used for HTML injection and GET /public/theme.
 */
const pool = require('../../database/pool');
const logger = require('../../config/logger');

let state = { theme: 'regular', version: 0, loadedAt: 0 };
let listener = null;

async function refresh() {
  const { rows } = await pool.query('SELECT christmas_mode, theme_version FROM site_settings WHERE id = 1');
  if (rows[0]) state = { theme: rows[0].christmas_mode ? 'christmas' : 'regular', version: rows[0].theme_version, loadedAt: Date.now() };
  return state;
}

async function current() {
  if (Date.now() - state.loadedAt > 10_000) await refresh();
  return state;
}

async function listen() {
  try {
    listener = await pool.connect();
    await listener.query('LISTEN theme_changed');
    listener.on('notification', () => { refresh().catch((err) => logger.warn({ err }, 'theme refresh failed')); });
    listener.on('error', () => { listener = null; setTimeout(listen, 5000); });
  } catch (err) {
    logger.warn({ err }, 'theme LISTEN unavailable; falling back to polling');
  }
}

function stop() { if (listener) { listener.release(); listener = null; } }

module.exports = { current, refresh, listen, stop };
