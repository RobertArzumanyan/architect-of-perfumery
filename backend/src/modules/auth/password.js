'use strict';
const bcrypt = require('bcryptjs');
const rules = require('../../services/businessRules');
const { E } = require('../../utils/errors');

const COST = process.env.NODE_ENV === 'test' ? 4 : 12;

async function assertPolicy(pw) {
  const min = Number(await rules.get('auth.password_min_length', 8)); // D19
  if (pw.length < min) throw E.validation([{ in: 'body', path: 'password', code: 'too_small', message: `min ${min}` }]);
}
const hash = (pw) => bcrypt.hash(pw, COST);
const verify = (pw, h) => bcrypt.compare(pw, h);
// Constant-ish time for unknown emails: compare against a fixed dummy hash.
const DUMMY = bcrypt.hashSync('dummy-password-for-timing', 4);

module.exports = { assertPolicy, hash, verify, DUMMY };
