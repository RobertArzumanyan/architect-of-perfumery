'use strict';
const crypto = require('crypto');

/** Assigns a request id (echoed as X-Request-Id) used in logs and error responses. */
module.exports = function requestContext(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  next();
};
