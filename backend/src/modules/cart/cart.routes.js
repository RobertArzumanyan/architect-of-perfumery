'use strict';
const v = require('./cart.validators');
const service = require('./cart.service');
const { createModuleRouter } = require('../../utils/route');

const api = createModuleRouter('Cart', { mountPath: '/cart' });
const d = 'Guest carts: web uses the `aop_cart` cookie; mobile sends/stores the `X-Cart-Token` header. Every response is a full server-priced cart (free gift lines are computed, never stored).';

api.get('/', { summary: 'Current cart (server-priced, incl. Buy 5 Get 1 gifts)', description: d, auth: 'optional', query: v.quoteQuery },
  async (req, res) => res.json(await service.get(req, res, { deliveryMethodId: req.query.deliveryMethodId })));
api.post('/items', { summary: 'Add a perfume (variant) to the cart', auth: 'optional', body: v.addItem, status: 200 },
  async (req, res) => res.json(await service.addItem(req, res, req.body)));
api.patch('/items/:itemId', { summary: 'Change quantity / gift wrap of a cart line', auth: 'optional', params: v.itemParams, body: v.updateItem },
  async (req, res) => res.json(await service.updateItem(req, res, req.params.itemId, req.body)));
api.delete('/items/:itemId', { summary: 'Remove a cart line', auth: 'optional', params: v.itemParams },
  async (req, res) => res.json(await service.removeItem(req, res, req.params.itemId)));
api.post('/gift-cards', { summary: 'Add a gift-card purchase (22 Gift Card page) to the cart', auth: 'optional', body: v.giftCardItem, status: 200 },
  async (req, res) => res.json(await service.addGiftCardItem(req, res, req.body)));
api.patch('/gift-cards/:itemId', { summary: 'Edit a gift-card purchase line', auth: 'optional', params: v.itemParams, body: v.giftCardItem },
  async (req, res) => res.json(await service.updateGiftCardItem(req, res, req.params.itemId, req.body)));
api.delete('/gift-cards/:itemId', { summary: 'Remove a gift-card purchase line', auth: 'optional', params: v.itemParams },
  async (req, res) => res.json(await service.removeGiftCardItem(req, res, req.params.itemId)));
api.post('/promo-code', { summary: 'Apply a promo code (validated server-side)', auth: 'optional', body: v.promoCode, status: 200 },
  async (req, res) => res.json(await service.applyPromoCode(req, res, req.body.code)));
api.delete('/promo-code', { summary: 'Remove the promo code', auth: 'optional' },
  async (req, res) => res.json(await service.removePromoCode(req, res)));
api.post('/applied-gift-cards', { summary: 'Pay with a gift card: apply its code to the cart', auth: 'optional', body: v.giftCard, status: 200 },
  async (req, res) => res.json(await service.applyGiftCard(req, res, req.body.code)));
api.delete('/applied-gift-cards/:giftCardId', { summary: 'Remove an applied gift card', auth: 'optional', params: v.giftCardParams },
  async (req, res) => res.json(await service.removeGiftCard(req, res, req.params.giftCardId)));

module.exports = api.router;
