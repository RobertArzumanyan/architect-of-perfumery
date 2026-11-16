'use strict';
const env = require('./config/env');
const logger = require('./config/logger');
const { createApp } = require('./app');
const pool = require('./database/pool');
const themeCache = require('./modules/settings/theme.cache');
const { startupCheck } = require('./database/startupCheck');

const app = createApp();
const server = app.listen(env.PORT, () => logger.info({ port: env.PORT }, 'AOP API listening'));
themeCache.listen();
if (env.NODE_ENV !== 'test') startupCheck();

function shutdown(signal) {
  logger.info({ signal }, 'shutting down');
  server.close(async () => {
    themeCache.stop();
    await pool.end().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
