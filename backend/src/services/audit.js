'use strict';
const { q } = require('../database/db');

const SECRET_KEYS = /pass|secret|token|key|signature|card|cvv|code_hash/i;

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEYS.test(k) ? '[redacted]' : redact(v)]));
  }
  return value;
}

/** Append an admin/system action to audit_log. `diff` is redacted before storage. */
function log(client, { actorId = null, action, entity, entityId = null, diff = null, ip = null }) {
  return q(client,
    'INSERT INTO audit_log (actor_user_id, action, entity, entity_id, diff, ip) VALUES ($1,$2,$3,$4,$5,$6)',
    [actorId, action, entity, entityId == null ? null : String(entityId), diff ? redact(diff) : null, ip]);
}

module.exports = { log, redact };
