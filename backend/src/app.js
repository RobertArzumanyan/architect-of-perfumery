'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const pinoHttp = require('pino-http');
const swaggerUi = require('swagger-ui-express');

const env = require('./config/env');
const logger = require('./config/logger');
const requestContext = require('./middleware/requestContext');
const { resolveSession } = require('./middleware/auth');
const locale = require('./middleware/locale');
const limits = require('./middleware/rateLimit');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const routes = require('./routes');
const openapi = require('./docs/openapi');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  require('./services/businessRules').warm(); // see businessRules.all()
  if (env.TRUST_PROXY) app.set('trust proxy', env.TRUST_PROXY); // number of proxy hops (nginx, TLS proxy)

  app.use(requestContext);
  app.use(pinoHttp({
    logger,
    genReqId: (req) => req.id,
    // Never log bodies; payment callbacks are logged as metadata only (Phase 2 §I.4).
    serializers: { req: (req) => ({ id: req.id, method: req.method, url: req.url.split('?')[0] }) },
    autoLogging: { ignore: (req) => req.url === '/health' },
  }));
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || env.corsOrigins.includes(origin)),
    credentials: true,
    exposedHeaders: ['X-Cart-Token', 'X-Request-Id', 'Idempotent-Replay'],
  }));
  app.use(cookieParser());
  app.use(express.json({ limit: '200kb' }));

  app.get('/health', async (_req, res) => {
    try { await require('./database/pool').query('SELECT 1'); res.json({ ok: true }); }
    catch { res.status(503).json({ ok: false }); }
  });

  // Uploaded media (product images, passport photos). Figma assets are served by the frontend.
  const uploads = path.resolve(env.UPLOAD_DIR);
  fs.mkdirSync(uploads, { recursive: true });
  app.use('/uploads', express.static(uploads, { maxAge: '7d', fallthrough: false }));

  // API documentation for web + mobile teams (ADR-001 §3).
  const doc = () => openapi.generate(env);
  app.get('/api/v1/openapi.json', (_req, res) => res.json(doc()));
  app.use('/api/docs', swaggerUi.serve, (req, res, next) => swaggerUi.setup(doc())(req, res, next));

  app.use('/api/v1', limits.global, resolveSession, locale, routes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
