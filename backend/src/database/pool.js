'use strict';
const { Pool, types } = require('pg');
const env = require('../config/env');
const logger = require('../config/logger');

// BIGINT ids and COUNT(*) come back as strings by default. Ids stay well below 2^53, so parse them.
types.setTypeParser(20, (v) => (v === null ? null : Number(v)));
// NUMERIC → Number (only used for aggregates; money is INTEGER AMD).
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.DATABASE_POOL_MAX,
  options: `-c statement_timeout=${env.DATABASE_STATEMENT_TIMEOUT_MS} -c lock_timeout=${env.DATABASE_LOCK_TIMEOUT_MS} -c timezone=UTC`,
});

pool.on('error', (err) => logger.error({ err }, 'idle pg client error'));

module.exports = pool;
