'use strict';
const service = require('./auth.service');
const sessions = require('./session.service');
const cartService = require('../cart/cart.service');
const cartIdentity = require('../cart/cart.identity');

/** Clients that keep the session token themselves (Bearer) instead of an httpOnly cookie: mobile app, Windows desktop admin. */
const TOKEN_CLIENTS = new Set(['mobile', 'desktop']);
const clientOf = (req) => (TOKEN_CLIENTS.has(req.get('x-client')) ? req.get('x-client') : 'web');

const ctxOf = (req) => ({
  clientType: clientOf(req),
  userAgent: req.get('user-agent'), ip: req.ip, locale: req.locale,
});

/** Web: token in httpOnly cookie. Mobile/desktop: token in body (ADR-001 §2). The guest cart is merged (T2). */
async function respondWithSession(req, res, status, { user, token, csrfToken }) {
  const guest = cartIdentity.guestToken(req);
  if (guest) {
    await cartService.mergeGuestCart(user.id, guest);
    res.clearCookie(cartIdentity.COOKIE, { path: '/' });
  }
  const body = { user, csrfToken };
  if (clientOf(req) !== 'web') body.token = token;
  else sessions.setCookie(res, token);
  res.status(status).json(body);
}

module.exports = {
  register: async (req, res) => respondWithSession(req, res, 201, await service.register(req.body, ctxOf(req))),
  login: async (req, res) => respondWithSession(req, res, 200, await service.login(req.body, ctxOf(req))),
  acceptInvite: async (req, res) => respondWithSession(req, res, 200, await service.acceptInvite(req.body, ctxOf(req))),
  logout: async (req, res) => {
    if (req.session) await sessions.destroy(null, req.session.sid);
    sessions.clearCookie(res);
    res.status(204).end();
  },
  me: async (req, res) => {
    res.json({
      user: req.user || null,
      permissions: [...req.permissions],
      csrfToken: req.session ? req.session.csrf_token : null,
    });
  },
  forgotPassword: async (req, res) => { await service.forgotPassword(req.body, req.locale); res.status(204).end(); },
  resetPassword: async (req, res) => { await service.resetPassword(req.body); res.status(204).end(); },
  verifyEmail: async (req, res) => res.json(await service.verifyEmail(req.body)),
  resendVerification: async (req, res) => res.json(await service.resendVerification(req.user.id)),
};
