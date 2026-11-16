'use strict';
/**
 * Reads open business decisions (D01–D35) from the business_rules table (ADR-001 §4).
 * Values are cached for 30 s per process; admin updates invalidate the cache immediately
 * on the instance that handled them.
 */
const { many } = require('../database/db');

let cache = null;
let loadedAt = 0;
let inflight = null;
const TTL = 30_000;

function load() {
  if (!inflight) {
    inflight = many(null, 'SELECT key, value, decision_id, approved FROM business_rules')
      .then((rows) => { cache = new Map(rows.map((r) => [r.key, r])); loadedAt = Date.now(); return cache; })
      .finally(() => { inflight = null; });
  }
  return inflight;
}

/**
 * Stale-while-revalidate: once loaded, callers never wait for a pool connection. This matters because
 * rules are read inside checkout/payment transactions; a cold read there needs a second connection and,
 * under load with every pool connection inside a transaction, would starve the pool (found by the
 * 25-concurrent-checkouts integration test). The cache is warmed when the app starts (app.js).
 */
async function all() {
  if (!cache) return load();
  if (Date.now() - loadedAt > TTL) load().catch(() => {});
  return cache;
}

/** get('auth.password_min_length', 8) — the fallback is only used if the row is missing. */
async function get(key, fallback) {
  const row = (await all()).get(key);
  return row ? row.value : fallback;
}

/** After an admin change: refresh now (the old values stay readable until the new ones arrive). */
function invalidate() { loadedAt = 0; return (inflight || Promise.resolve()).catch(() => {}).then(load).catch(() => {}); }

module.exports = { get, all, invalidate, warm: () => load().catch(() => {}) };
