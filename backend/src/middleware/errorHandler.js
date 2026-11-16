'use strict';
const { AppError, fromPg } = require('../utils/errors');
const logger = require('../config/logger');
const { translate } = require('../utils/i18n');

function notFound(_req, _res, next) {
  next(new AppError(404, 'ROUTE_NOT_FOUND'));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let e = err instanceof AppError ? err : fromPg(err);
  if (!e && err && err.type === 'entity.parse.failed') e = new AppError(400, 'MALFORMED_JSON');
  if (!e && err && err.code === 'LIMIT_FILE_SIZE') e = new AppError(413, 'FILE_TOO_LARGE');
  if (!e) {
    logger.error({ err, reqId: req.id, path: req.path }, 'unhandled error');
    e = new AppError(500, 'INTERNAL_ERROR');
  } else if (e.status >= 500) {
    logger.error({ err, reqId: req.id }, e.code);
  }
  res.status(e.status).json({
    error: {
      code: e.code,
      message_key: e.messageKey,
      message: translate(req.locale || 'en', e.messageKey, e.code),
      details: e.details,
      request_id: req.id,
    },
  });
}

module.exports = { notFound, errorHandler };
