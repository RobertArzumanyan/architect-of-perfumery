'use strict';
/** Public content: CMS pages (10, 11, 14, 19, 20, 21, 60–65) and the homepage sections for the active theme (01). */
const service = require('./cms.service');
const { createModuleRouter } = require('../../utils/route');
const { E } = require('../../utils/errors');

const api = createModuleRouter('Content', { mountPath: '/content' });
// Slugs may be nested (policies/delivery), so the page path is matched with a wildcard.
api.get('/pages/*', { summary: 'Published CMS page in the request locale (EN fallback)' }, async (req, res) => {
  const slug = String(req.params[0] || '');
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(slug) || slug.length > 120) throw E.notFound('PAGE_NOT_FOUND');
  res.json(await service.page(slug, req.locale));
});

api.get('/homepage', { summary: 'Homepage sections in Figma order for the active theme, with collections/products/wraps resolved' }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  // Website-editor preview may ask for the other theme's sections; ignored for everyone else.
  const preview = req.query.theme && req.permissions && req.permissions.has('site_editor.manage') && ['regular', 'christmas'].includes(req.query.theme) ? req.query.theme : null;
  res.json(await service.homepage(req.locale, req.user ? req.user.id : null, preview));
});

api.get('/collections', { summary: 'Active collections with cover images (tiles on 01 / 10 / 11)' }, async (req, res) => {
  res.json(await service.collections(req.locale));
});

module.exports = api.router;
