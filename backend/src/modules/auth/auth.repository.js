'use strict';
const { one, q } = require('../../database/db');

module.exports = {
  findByEmail: (client, email) => one(client, 'SELECT * FROM users WHERE email = $1', [email]),
  findById: (client, id) => one(client, 'SELECT * FROM users WHERE id = $1', [id]),
  insertUser: (client, u) => one(client,
    `INSERT INTO users (email, password_hash, first_name, last_name, phone, preferred_locale)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, email, first_name, last_name, phone, preferred_locale`,
    [u.email, u.passwordHash, u.firstName, u.lastName, u.phone || null, u.locale || 'en']),
  recordFailedLogin: (client, id, lockMinutes, maxAttempts) => q(client,
    `UPDATE users SET failed_login_count = failed_login_count + 1,
       locked_until = CASE WHEN failed_login_count + 1 >= $3 THEN now() + ($2 || ' minutes')::interval ELSE locked_until END
     WHERE id = $1`, [id, String(lockMinutes), maxAttempts]),
  recordSuccessfulLogin: (client, id) => q(client,
    'UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [id]),
  updatePassword: (client, id, hash) => q(client, 'UPDATE users SET password_hash = $2 WHERE id = $1', [id, hash]),
  insertReset: (client, userId, tokenHash) => q(client,
    "INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '1 hour')", [userId, tokenHash]),
  /** Atomically consumes a reset token; returns user_id or null. */
  consumeReset: (client, tokenHash) => one(client,
    `UPDATE password_resets SET used_at = now()
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now() RETURNING user_id`, [tokenHash]),
};
