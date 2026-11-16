'use strict';
/**
 * Declarative route definition: one call registers the Express handler AND the OpenAPI path.
 *
 *   const api = createModuleRouter('Catalog');
 *   api.get('/products', { summary, auth: 'public', query: schema, responses }, handler);
 *
 * auth: 'public' | 'optional' | 'user' | { permission: 'orders.manage' } (string or array)
 */
const { Router } = require('express');
const validate = require('../middleware/validate');
const { requireAuth, requirePermission, csrf } = require('../middleware/auth');
const asyncHandler = require('./asyncHandler');
const { registry, ErrorSchema, z } = require('../docs/openapi');

const toOpenApiPath = (p) => p.replace(/:([A-Za-z_]+)/g, '{$1}').replace(/\*$/, '{path}');

function createModuleRouter(tag, { mountPath = '' } = {}) {
  const router = Router();

  function add(method, path, meta, ...handlers) {
    const mw = [];
    const auth = meta.auth || 'public';
    if (auth === 'user') mw.push(requireAuth);
    else if (auth && typeof auth === 'object' && auth.permission) {
      mw.push(requirePermission(...[].concat(auth.permission)));
    }
    if (method !== 'get') mw.push(csrf);
    if (meta.middleware) mw.push(...[].concat(meta.middleware));
    if (meta.body || meta.query || meta.params) mw.push(validate({ body: meta.body, query: meta.query, params: meta.params }));
    router[method](path, ...mw, ...handlers.map(asyncHandler));

    const security = auth === 'public' ? [] : auth === 'optional'
      ? [{}, { cookieSession: [] }, { bearerSession: [] }]
      : [{ cookieSession: [] }, { bearerSession: [] }];
    const status = meta.status || (method === 'post' ? 201 : 200);
    const responses = {
      [status]: meta.response
        ? { description: meta.responseDescription || 'Success', content: { 'application/json': { schema: meta.response } } }
        : { description: meta.responseDescription || (status === 204 ? 'No content' : 'Success') },
      default: { description: 'Error (see docs/api/ERRORS.md)', content: { 'application/json': { schema: ErrorSchema } } },
    };
    const permission = auth && auth.permission ? ` Requires permission: \`${[].concat(auth.permission).join('`, `')}\`.` : '';
    registry.registerPath({
      method,
      path: toOpenApiPath(mountPath + path),
      tags: [tag],
      summary: meta.summary,
      description: (meta.description || '') + permission + (meta.idempotent ? ' Requires header `Idempotency-Key: <uuid>`.' : ''),
      security,
      request: {
        ...(meta.params ? { params: meta.params } : {}),
        ...(meta.query ? { query: meta.query } : {}),
        ...(meta.body ? { body: { content: { 'application/json': { schema: meta.body } } } } : {}),
      },
      responses,
    });
  }

  return {
    router,
    get: (p, m, ...h) => add('get', p, m, ...h),
    post: (p, m, ...h) => add('post', p, m, ...h),
    put: (p, m, ...h) => add('put', p, m, ...h),
    patch: (p, m, ...h) => add('patch', p, m, ...h),
    delete: (p, m, ...h) => add('delete', p, m, ...h),
    z,
  };
}

module.exports = { createModuleRouter };
