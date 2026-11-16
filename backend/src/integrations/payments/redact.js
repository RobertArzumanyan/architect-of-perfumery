'use strict';
/**
 * Payment payload redaction (Phase 2 §I.4): allow-list → mask card-like numbers (Luhn) → hash.
 * The raw body is never persisted; only payload_redacted + sha256(raw).
 */
const crypto = require('crypto');

function luhn(d) {
  let s = 0; let dbl = false;
  for (let i = d.length - 1; i >= 0; i -= 1) {
    let n = d.charCodeAt(i) - 48;
    if (dbl) { n *= 2; if (n > 9) n -= 9; }
    s += n; dbl = !dbl;
  }
  return s % 10 === 0;
}

function maskCardNumbers(value) {
  return String(value).replace(/(?<!\d)(\d{13,19})(?!\d)/g, (m) => (luhn(m) ? `****${m.slice(-4)}` : m));
}

function redact(payload, allowList) {
  const out = {};
  for (const key of allowList) {
    if (payload[key] === undefined || payload[key] === null) continue;
    out[key] = maskCardNumbers(payload[key]);
  }
  return out;
}

const sha256 = (raw) => crypto.createHash('sha256').update(typeof raw === 'string' ? raw : JSON.stringify(raw)).digest('hex');

module.exports = { redact, maskCardNumbers, sha256, luhn };
