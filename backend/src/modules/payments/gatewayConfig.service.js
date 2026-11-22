'use strict';
/**
 * Card gateway configuration (Admin → Payment settings).
 *  - one row per adapter; at most one active gateway;
 *  - non-secret fields in public_config, secrets AES-256-GCM encrypted (secretBox) — never returned, never logged;
 *  - activation requires an implemented adapter, complete credentials, a successful connectivity test after the
 *    last change, and HTTPS public URLs in production mode. Changing settings never touches source code.
 */
const env = require('../../config/env');
const { one, many, q, withTransaction } = require('../../database/db');
const gateways = require('../../integrations/payments/gateways');
const box = require('../../integrations/payments/secretBox');
const audit = require('../../services/audit');
const { E } = require('../../utils/errors');

const TEST_TIMEOUT_MS = () => env.PAYMENT_HTTP_TIMEOUT_MS + 2000;

/**
 * Non-card payment methods whose credentials are also managed here (same encrypted storage). They are not
 * "activated" as the card gateway; they are switched on/off with the payment-method toggles.
 */
const WALLETS = {
  idram: {
    key: 'idram', label: 'Idram', kind: 'wallet', implemented: true, modes: ['production'], supportsRefund: false, supportsConnectivityTest: false,
    description: 'Idram merchant account: the customer pays in Idram; Idram confirms with a checksum-signed result callback.',
    fields: [
      { name: 'receiverId', label: 'Receiver account (EDP_REC_ACCOUNT)', secret: false, required: true },
      { name: 'secretKey', label: 'Secret key', secret: true, required: true },
    ],
  },
};
const resolve = (key) => gateways.get(key) || WALLETS[key] || null;

const rowFor = (c, key, lock = false) => one(c, `SELECT * FROM payment_gateway_configs WHERE gateway = $1 ${lock ? 'FOR UPDATE' : ''}`, [key]);
const onlineEnabled = async (c) => !!(await one(c, "SELECT is_enabled FROM payment_settings WHERE provider = 'card_gateway' AND is_enabled"));

function missingFields(adapter, row) {
  if (!row) return adapter.fields.filter((f) => f.required).map((f) => f.name);
  const pub = row.public_config || {};
  const sec = new Set(row.secret_fields || []);
  return adapter.fields.filter((f) => f.required && (f.secret ? !sec.has(f.name) : !String(pub[f.name] || '').trim())).map((f) => f.name);
}

/** Why this gateway cannot take payments right now (null = it can). */
function blocker(adapter, row) {
  if (!adapter.implemented) return 'ADAPTER_NOT_IMPLEMENTED';
  if (!row) return 'NOT_CONFIGURED';
  if (missingFields(adapter, row).length) return 'CREDENTIALS_INCOMPLETE';
  if (row.secret_fields.length && !box.isReady()) return 'ENCRYPTION_KEY_MISSING';
  if (row.mode === 'production') {
    if (!adapter.modes.includes('production')) return 'PRODUCTION_NOT_SUPPORTED';
    if (!/^https:/.test(env.PUBLIC_API_URL) || !/^https:/.test(env.PUBLIC_WEB_URL)) return 'HTTPS_REQUIRED';
  }
  if (env.isProd && row.mode !== 'production') return 'TEST_MODE_IN_PRODUCTION';
  return null;
}

function walletView(w, row) {
  const missing = missingFields(w, row);
  const envFallback = w.key === 'idram' && !!(env.IDRAM_RECEIVER_ID && env.IDRAM_SECRET_KEY);
  const complete = !!row && !missing.length;
  return {
    key: w.key, label: w.label, description: w.description, kind: 'wallet', modes: w.modes,
    fields: w.fields.map(({ name, label, secret, required, help }) => ({ name, label, secret: !!secret, required: !!required, help: help || null })),
    status: complete ? 'ready' : row ? 'incomplete' : (envFallback ? 'environment' : 'not_configured'),
    source: complete ? 'admin' : (envFallback ? 'environment' : null), missing,
    config: row ? { mode: row.mode, publicConfig: row.public_config, secretFields: row.secret_fields, updatedAt: row.updated_at } : null,
  };
}

function view(adapter, row) {
  if (adapter.kind === 'wallet') return walletView(adapter, row);
  const block = blocker(adapter, row);
  let status = 'not_configured';
  if (row && row.is_active && !block) status = 'active';
  else if (!adapter.implemented) status = row ? 'awaiting_adapter' : 'awaiting_adapter';
  else if (row && missingFields(adapter, row).length) status = 'incomplete';
  else if (row && !block) status = row.last_test_ok ? 'ready' : 'untested';
  else if (row) status = 'blocked';
  return {
    key: adapter.key, label: adapter.label, description: adapter.description, implemented: adapter.implemented,
    modes: adapter.modes, supportsRefund: adapter.supportsRefund, supportsConnectivityTest: adapter.supportsConnectivityTest,
    fields: adapter.fields.map(({ name, label, secret, required, help }) => ({ name, label, secret: !!secret, required: !!required, help: help || null })),
    status, blocker: block, missing: missingFields(adapter, row),
    config: row ? {
      mode: row.mode, isActive: row.is_active, publicConfig: row.public_config, secretFields: row.secret_fields,
      lastTest: row.last_test_at ? { at: row.last_test_at, ok: row.last_test_ok, message: row.last_test_message } : null,
      updatedAt: row.updated_at,
    } : null,
  };
}

async function overview() {
  const rows = await many(null, 'SELECT * FROM payment_gateway_configs');
  const by = Object.fromEntries(rows.map((r) => [r.gateway, r]));
  const list = gateways.list().map((g) => view(g, by[g.key]));
  const active = list.find((g) => g.config && g.config.isActive) || null;
  const availability = await cardAvailability();
  return {
    wallets: Object.values(WALLETS).map((w) => walletView(w, by[w.key])),
    onlineEnabled: await onlineEnabled(null), encryptionReady: box.isReady(), environment: env.NODE_ENV,
    publicUrls: { api: env.PUBLIC_API_URL, web: env.PUBLIC_WEB_URL, https: /^https:/.test(env.PUBLIC_API_URL) && /^https:/.test(env.PUBLIC_WEB_URL) },
    active: active ? active.key : null, checkoutAvailable: availability.available, checkoutBlocker: availability.reason,
    gateways: list,
  };
}

const clean = (v) => String(v == null ? '' : v).trim();

async function save(key, body, actor, ip) {
  const adapter = resolve(key);
  if (!adapter) throw E.notFound('GATEWAY_NOT_FOUND');
  const mode = body.mode || 'test';
  if (!adapter.modes.includes(mode)) throw E.badRequest('MODE_NOT_SUPPORTED', { modes: adapter.modes });
  const pubFields = adapter.fields.filter((f) => !f.secret).map((f) => f.name);
  const secFields = adapter.fields.filter((f) => f.secret).map((f) => f.name);
  const unknown = [...Object.keys(body.publicConfig || {}).filter((k) => !pubFields.includes(k)), ...Object.keys(body.secrets || {}).filter((k) => !secFields.includes(k))];
  if (unknown.length) throw E.badRequest('UNKNOWN_GATEWAY_FIELDS', { fields: unknown });
  const publicConfig = {};
  for (const f of pubFields) { const v = clean((body.publicConfig || {})[f]); if (v) publicConfig[f] = v.slice(0, 200); }
  const secretChanges = Object.entries(body.secrets || {}).filter(([, v]) => v !== undefined && v !== '');
  if (secretChanges.some(([, v]) => v !== null) && !box.isReady()) throw E.unavailable('PAYMENT_CONFIG_KEY_MISSING');

  return withTransaction(async (c) => {
    const row = await rowFor(c, key, true);
    let secrets = {};
    if (row && row.secrets_ciphertext && secretChanges.length) {
      try { secrets = box.decryptJson(row.secrets_ciphertext, key); } catch (e) {
        // Unreadable (key changed): only allowed if ALL stored secret fields are being replaced or cleared.
        const touched = new Set(secretChanges.map(([k]) => k));
        if (!row.secret_fields.every((f) => touched.has(f))) throw E.conflict('STORED_CREDENTIALS_UNREADABLE', { fields: row.secret_fields });
        secrets = {};
      }
    } else if (row && row.secrets_ciphertext) {
      secrets = null; // untouched: keep ciphertext as is
    }
    let ciphertext = row ? row.secrets_ciphertext : null;
    let fields = row ? row.secret_fields : [];
    if (secrets) {
      for (const [k, v] of secretChanges) { if (v === null) delete secrets[k]; else secrets[k] = String(v).slice(0, 500); }
      fields = Object.keys(secrets).sort();
      ciphertext = fields.length ? box.encryptJson(secrets, key) : null;
    }
    const saved = await one(c, `INSERT INTO payment_gateway_configs (gateway, mode, public_config, secrets_ciphertext, secret_fields, updated_by)
        VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (gateway) DO UPDATE SET mode = $2, public_config = $3, secrets_ciphertext = $4, secret_fields = $5, updated_by = $6,
          updated_at = now(), last_test_at = NULL, last_test_ok = NULL, last_test_message = NULL
        RETURNING *`, [key, mode, publicConfig, ciphertext, fields, actor]);
    // An active gateway that no longer satisfies the activation rules is switched off instead of failing at checkout.
    let deactivated = false;
    if (saved.is_active && adapter.kind !== 'wallet' && blocker(adapter, saved)) {
      await q(c, 'UPDATE payment_gateway_configs SET is_active = false WHERE id = $1', [saved.id]);
      saved.is_active = false; deactivated = true;
    }
    await audit.log(c, {
      actorId: actor, action: 'payments.gateway.save', entity: 'payment_gateway_configs', entityId: key, ip,
      diff: { mode, publicConfig, credentialsChanged: secretChanges.map(([k, v]) => (v === null ? `${k}:cleared` : `${k}:updated`)), deactivated },
    });
    return { ...view(adapter, saved), deactivated };
  });
}

/** Decrypted context for an adapter (backend memory only). */
async function contextFor(key, c = null) {
  const adapter = gateways.get(key);
  if (!adapter) return null;
  const row = await rowFor(c, key);
  if (!row) return { adapter, row: null, ctx: null };
  const secrets = row.secrets_ciphertext ? box.decryptJson(row.secrets_ciphertext, key) : {};
  return { adapter, row, ctx: { mode: row.mode, config: row.public_config || {}, secrets } };
}

function withTimeout(promise, ms, what) {
  const { timeout } = require('../../integrations/payments/gateways/errors');
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(timeout(what)), ms); })]).finally(() => clearTimeout(t));
}

async function testConnection(key, actor, ip) {
  const found = await contextFor(key);
  if (!found) throw E.notFound('GATEWAY_NOT_FOUND');
  const { adapter, row } = found;
  if (!row) throw E.conflict('GATEWAY_NOT_CONFIGURED');
  const missing = missingFields(adapter, row);
  let result;
  if (missing.length) result = { ok: false, message: `Missing fields: ${missing.join(', ')}` };
  else {
    try {
      const r = await withTimeout(adapter.testConnection(found.ctx), TEST_TIMEOUT_MS(), 'testConnection');
      result = { ok: !!r.ok, message: String(r.message || '').slice(0, 300) };
    } catch (e) {
      result = { ok: false, message: String(e.message || 'connection failed').slice(0, 300), kind: e.kind };
    }
  }
  await q(null, 'UPDATE payment_gateway_configs SET last_test_at = now(), last_test_ok = $2, last_test_message = $3 WHERE gateway = $1', [key, result.ok, result.message]);
  await audit.log(null, { actorId: actor, action: 'payments.gateway.test', entity: 'payment_gateway_configs', entityId: key, ip, diff: { ok: result.ok, message: result.message } });
  return result;
}

async function setActive(key, active, actor, ip) {
  const adapter = gateways.get(key);
  if (!adapter) throw E.notFound('GATEWAY_NOT_FOUND');
  return withTransaction(async (c) => {
    const row = await rowFor(c, key, true);
    if (active) {
      const block = blocker(adapter, row);
      if (block) throw E.conflict(block, { missing: missingFields(adapter, row) });
      if (!row.last_test_ok) throw E.conflict('CONNECTION_TEST_REQUIRED');
      await q(c, 'UPDATE payment_gateway_configs SET is_active = false WHERE is_active AND gateway <> $1', [key]);
      await q(c, 'UPDATE payment_gateway_configs SET is_active = true WHERE gateway = $1', [key]);
    } else if (row) {
      await q(c, 'UPDATE payment_gateway_configs SET is_active = false WHERE gateway = $1', [key]);
    }
    await audit.log(c, { actorId: actor, action: active ? 'payments.gateway.activate' : 'payments.gateway.deactivate', entity: 'payment_gateway_configs', entityId: key, ip });
    return view(adapter, await rowFor(c, key));
  });
}

/** Can customers pay by card right now? (online payments switched on + a usable active gateway) */
async function cardAvailability() {
  if (!(await onlineEnabled(null))) return { available: false, reason: 'ONLINE_PAYMENTS_DISABLED' };
  const row = await one(null, 'SELECT * FROM payment_gateway_configs WHERE is_active');
  if (!row) return { available: false, reason: 'NO_ACTIVE_GATEWAY' };
  const adapter = gateways.get(row.gateway);
  if (!adapter) return { available: false, reason: 'GATEWAY_UNAVAILABLE_ON_SERVER' };
  const block = blocker(adapter, row);
  return block ? { available: false, reason: block } : { available: true, gateway: row.gateway, mode: row.mode };
}

/** Decrypted credentials of a wallet method saved in the Admin Panel (backend memory only), or null. */
async function walletCredentials(key) {
  const w = WALLETS[key];
  if (!w) return null;
  const row = await rowFor(null, key);
  if (!row || missingFields(w, row).length) return null;
  return { ...(row.public_config || {}), ...(row.secrets_ciphertext ? box.decryptJson(row.secrets_ciphertext, key) : {}) };
}

async function activeContext() {
  const row = await one(null, 'SELECT gateway FROM payment_gateway_configs WHERE is_active');
  return row ? contextFor(row.gateway) : null;
}

module.exports = { overview, walletCredentials, save, testConnection, setActive, cardAvailability, activeContext, contextFor, withTimeout, missingFields, blocker };
