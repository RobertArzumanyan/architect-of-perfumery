'use strict';
/**
 * OpenAPI 3.1 registry (ADR-001 §3). Routes are registered through utils/route.js, which records
 * the same zod schemas that validate requests, so documentation cannot drift from behaviour.
 */
const { z } = require('zod');
const { OpenAPIRegistry, OpenApiGeneratorV31, extendZodWithOpenApi } = require('@asteasolutions/zod-to-openapi');

extendZodWithOpenApi(z);
const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'cookieSession', { type: 'apiKey', in: 'cookie', name: 'aop_session' });
registry.registerComponent('securitySchemes', 'bearerSession', { type: 'http', scheme: 'bearer', description: 'Mobile clients: token returned by /auth/login with header X-Client: mobile' });

const ErrorSchema = z.object({
  error: z.object({
    code: z.string(), message_key: z.string(), message: z.string(),
    details: z.any().optional(), request_id: z.string(),
  }),
});

function generate(env) {
  const gen = new OpenApiGeneratorV31(registry.definitions);
  return gen.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Architect of Perfumery API',
      version: '1.0.0',
      description: 'REST API for the AOP web store and future iOS/Android apps. See docs/api/README.md for authentication, errors, idempotency, localisation and pagination conventions.',
    },
    servers: [{ url: `${env.PUBLIC_API_URL}/api/v1` }],
  });
}

module.exports = { registry, generate, ErrorSchema, z };
