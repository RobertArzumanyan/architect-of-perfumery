'use strict';
const { many, one, q } = require('../../database/db');
const catalogRepo = require('../catalog/catalog.repository');
const { E } = require('../../utils/errors');
const { createModuleRouter } = require('../../utils/route');

const api = createModuleRouter('Wishlist', { mountPath: '/wishlist' });
const { z } = api;
const P = z.object({ productId: z.coerce.number().int().positive() });

api.get('/', { summary: '74 Account wishlist (product cards)', auth: 'user' }, async (req, res) => {
  const ids = (await many(null, 'SELECT product_id FROM wishlist_items WHERE user_id = $1 ORDER BY created_at DESC', [req.user.id])).map((r) => r.product_id);
  if (!ids.length) return res.json({ items: [] });
  const rows = await catalogRepo.cardRowsByIds(ids, req.locale);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const service = require('../catalog/catalog.service');
  // reuse the catalog card presenter through a list call with explicit ids
  const cards = await service.presentCards(ids.map((id) => byId.get(id)).filter(Boolean), req.locale, req.user.id);
  res.json({ items: cards });
});
api.post('/:productId', { summary: 'Add to wishlist (heart icon)', auth: 'user', params: P, status: 204 }, async (req, res) => {
  const p = await one(null, "SELECT id FROM products WHERE id = $1 AND status = 'active'", [req.params.productId]);
  if (!p) throw E.notFound('PRODUCT_NOT_FOUND');
  await q(null, 'INSERT INTO wishlist_items (user_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id, p.id]);
  res.status(204).end();
});
api.delete('/:productId', { summary: 'Remove from wishlist', auth: 'user', params: P, status: 204 }, async (req, res) => {
  await q(null, 'DELETE FROM wishlist_items WHERE user_id = $1 AND product_id = $2', [req.user.id, req.params.productId]);
  res.status(204).end();
});

module.exports = api.router;
