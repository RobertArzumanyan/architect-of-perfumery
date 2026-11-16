'use strict';
const { E } = require('../utils/errors');

/**
 * Validates req.body / req.query / req.params with zod schemas and replaces them with the parsed
 * (typed, stripped) values. Unknown keys are stripped, so clients cannot smuggle fields
 * (e.g. prices, gift flags) into business logic.
 */
module.exports = function validate(schemas) {
  return (req, _res, next) => {
    const details = [];
    for (const part of ['params', 'query', 'body']) {
      if (!schemas[part]) continue;
      const r = schemas[part].safeParse(req[part] ?? {});
      if (!r.success) {
        for (const i of r.error.issues) {
          details.push({ in: part, path: i.path.join('.'), code: i.code, message: i.message });
        }
      } else {
        req[part] = r.data;
      }
    }
    if (details.length) return next(E.validation(details));
    next();
  };
};
