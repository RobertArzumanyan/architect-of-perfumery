'use strict';
/**
 * Encryption at rest for payment gateway credentials (AES-256-GCM, authenticated).
 * Format: "v1:<keyId>:<iv>:<tag>:<ciphertext>" (base64 parts). The key comes ONLY from the environment
 * (PAYMENT_CONFIG_KEY); the database holds ciphertext. The gateway key is bound as associated data, so a
 * ciphertext copied to another gateway's row does not decrypt. Plaintext secrets never leave the backend.
 */
const crypto = require('crypto');
const env = require('../../config/env');

class SecretBoxError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function key() {
  if (!env.PAYMENT_CONFIG_KEY) throw new SecretBoxError('PAYMENT_CONFIG_KEY_MISSING', 'PAYMENT_CONFIG_KEY is not set on the server');
  const k = Buffer.from(env.PAYMENT_CONFIG_KEY, 'base64');
  if (k.length !== 32) throw new SecretBoxError('PAYMENT_CONFIG_KEY_INVALID', 'PAYMENT_CONFIG_KEY must be 32 bytes (base64)');
  return k;
}
const keyId = (k) => crypto.createHash('sha256').update(k).digest('hex').slice(0, 8);
const isReady = () => { try { key(); return true; } catch { return false; } };

function encryptJson(obj, aad) {
  const k = key();
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  c.setAAD(Buffer.from(`aop-payment-config:${aad}`));
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return ['v1', keyId(k), iv.toString('base64'), c.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

function decryptJson(blob, aad) {
  if (!blob) return {};
  const k = key();
  const [v, kid, iv, tag, data] = String(blob).split(':');
  if (v !== 'v1') throw new SecretBoxError('SECRETS_FORMAT', 'unknown credentials format');
  if (kid !== keyId(k)) throw new SecretBoxError('PAYMENT_CONFIG_KEY_CHANGED', 'credentials were encrypted with a different PAYMENT_CONFIG_KEY; re-enter them');
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64'));
    d.setAAD(Buffer.from(`aop-payment-config:${aad}`));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8'));
  } catch {
    throw new SecretBoxError('SECRETS_UNREADABLE', 'stored credentials cannot be decrypted (tampered or wrong key)');
  }
}

module.exports = { encryptJson, decryptJson, isReady, SecretBoxError };
