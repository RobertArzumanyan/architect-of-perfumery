'use strict';
/**
 * Resolves the caller's cart: the user's cart when signed in, otherwise a guest cart identified by
 * an opaque token (web: httpOnly cookie `aop_cart`; mobile: header `X-Cart-Token`). Only the token's
 * SHA-256 is stored.
 */
const env = require('../../config/env');
const repo = require('./cart.repository');
const { sha256, randomToken } = require('../../utils/crypto');

const COOKIE = 'aop_cart';

function guestToken(req) {
  return req.get('x-cart-token') || (req.cookies && req.cookies[COOKIE]) || null;
}

/** Find (and optionally create) the cart for this request. Returns { cart, newGuestToken }. */
async function resolve(client, req, { create = false, lock = false } = {}) {
  if (req.user) {
    let cart = await repo.byUser(client, req.user.id, lock);
    if (!cart && create) cart = await repo.createForUser(client, req.user.id);
    return { cart, newGuestToken: null };
  }
  const token = guestToken(req);
  if (token) {
    const cart = await repo.byGuestHash(client, sha256(token), lock);
    if (cart) return { cart, newGuestToken: null };
  }
  if (!create) return { cart: null, newGuestToken: null };
  const fresh = randomToken(24);
  const cart = await repo.createGuest(client, sha256(fresh));
  return { cart, newGuestToken: fresh };
}

function exposeToken(req, res, token) {
  if (!token) return;
  res.set('X-Cart-Token', token); // mobile clients persist this
  if (req.get('x-client') !== 'mobile' && req.get('x-client') !== 'desktop') { // token clients use no cookies
    res.cookie(COOKIE, token, { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax', path: '/', domain: env.COOKIE_DOMAIN, maxAge: 30 * 24 * 3600 * 1000 });
  }
}

module.exports = { resolve, exposeToken, guestToken, COOKIE };
