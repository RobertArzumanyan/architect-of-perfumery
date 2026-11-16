'use strict';
const v = require('./catalog.validators');
const service = require('./catalog.service');
const { createModuleRouter } = require('../../utils/route');

const api = createModuleRouter('Catalog');
const uid = (req) => (req.user ? req.user.id : null);

api.get('/products', { summary: 'Product list (12 Shop) with filters, search, sort and pagination', auth: 'optional', query: v.list },
  async (req, res) => res.json(await service.list(req.query, req.locale, uid(req))));
api.get('/products/:slug', { summary: 'Product detail (40 Product page / 31 Quick view)', auth: 'optional', params: v.slug },
  async (req, res) => res.json(await service.detail(req.params.slug, req.locale, uid(req))));
api.get('/products/:slug/similar', { summary: 'Similar perfumes (40 Product page)', auth: 'optional', params: v.slug },
  async (req, res) => res.json(await service.similar(req.params.slug, req.locale, uid(req))));
api.get('/filters', { summary: 'Filter facets for the shop sidebar / 30 Filter drawer' },
  async (req, res) => res.json(await service.facets(req.locale)));
api.get('/search/suggest', { summary: 'Header search popup (32) suggestions', query: v.suggest },
  async (req, res) => res.json(await service.suggest(req.query.q, req.locale)));

module.exports = api.router;
