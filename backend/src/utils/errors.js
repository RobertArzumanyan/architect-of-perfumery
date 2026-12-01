'use strict';
/**
 * Application error with a stable machine code (for web + mobile clients) and an i18n message key.
 * Response shape: { error: { code, message_key, message, details } } — see docs/api/ERRORS.md.
 */
class AppError extends Error {
  constructor(status, code, messageKey, details) {
    super(code);
    this.status = status;
    this.code = code;
    this.messageKey = messageKey || `errors.${code.toLowerCase()}`;
    this.details = details;
  }
}

const E = {
  badRequest: (code, details) => new AppError(400, code, undefined, details),
  validation: (details) => new AppError(422, 'VALIDATION_FAILED', 'errors.validation_failed', details),
  unauthorized: (code = 'UNAUTHENTICATED') => new AppError(401, code),
  forbidden: (code = 'FORBIDDEN', details) => new AppError(403, code, undefined, details),
  notFound: (code = 'NOT_FOUND', details) => new AppError(404, code, undefined, details),
  conflict: (code, details) => new AppError(409, code, undefined, details),
  tooMany: (code = 'RATE_LIMITED', details) => new AppError(429, code, undefined, details),
  unavailable: (code = 'SERVICE_UNAVAILABLE', details) => new AppError(503, code, undefined, details),
};

/** Map PostgreSQL constraint violations to client-meaningful errors (defence in depth). */
function fromPg(err) {
  switch (err && err.code) {
    case '23505': return new AppError(409, 'DUPLICATE', 'errors.duplicate', { constraint: err.constraint });
    case '23503': return new AppError(409, 'REFERENCED', 'errors.referenced', { constraint: err.constraint });
    case '23514': return new AppError(409, 'CONSTRAINT_VIOLATION', 'errors.constraint_violation', { constraint: err.constraint });
    case '23P01': return new AppError(409, 'CONFLICT', 'errors.conflict', { constraint: err.constraint });
    case '22P02': return new AppError(400, 'INVALID_INPUT', 'errors.invalid_input');
    default: return null;
  }
}

module.exports = { AppError, E, fromPg };
