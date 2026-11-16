'use strict';
const crypto = require('crypto');

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};
/** Human-friendly gift-card code: 16 chars from an unambiguous alphabet, grouped XXXX-XXXX-XXXX-XXXX. */
function giftCardCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(16);
  let s = '';
  for (let i = 0; i < 16; i += 1) s += alphabet[bytes[i] % alphabet.length];
  return s.match(/.{4}/g).join('-');
}
const normalizeGiftCode = (code) => String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');

module.exports = { sha256, randomToken, safeEqual, giftCardCode, normalizeGiftCode };
