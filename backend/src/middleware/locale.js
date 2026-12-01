'use strict';
/**
 * Resolves the request locale. English is the default ALWAYS (Phase 2 §F.1):
 * explicit X-Locale header / ?locale → user's saved preference → 'en'.
 * Accept-Language is deliberately ignored.
 */
const SUPPORTED = ['en', 'hy', 'ru'];

module.exports = function locale(req, _res, next) {
  const explicit = (req.get('x-locale') || req.query.locale || '').toString().toLowerCase();
  if (SUPPORTED.includes(explicit)) req.locale = explicit;
  else if (req.user && SUPPORTED.includes(req.user.preferredLocale)) req.locale = req.user.preferredLocale;
  else req.locale = 'en';
  next();
};
module.exports.SUPPORTED = SUPPORTED;
