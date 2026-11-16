'use strict';
/** Admin API (Figma 90–B1 + Promotional Campaigns). Every route declares its permission (Phase 2 §H). */
const multer = require('multer');
const env = require('../../config/env');
const { createModuleRouter } = require('../../utils/route');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.UPLOAD_MAX_MB * 1024 * 1024, files: 1 } });
const api = createModuleRouter('Admin', { mountPath: '/admin' });

require('./dashboard.admin').register(api);
require('./orders.admin').register(api);
require('./catalog.admin').register(api, { upload });
require('./people.admin').register(api);
require('./commerce.admin').register(api);
require('./operations.admin').register(api);
require('./content.admin').register(api);
require('./config.admin').register(api, { upload });

module.exports = api.router;
