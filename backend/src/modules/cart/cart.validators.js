'use strict';
const { z } = require('zod');

const id = z.coerce.number().int().positive();
const giftCardItem = z.object({
  designId: id,
  amount: z.number().int().positive(),
  recipientName: z.string().trim().min(1).max(120),
  recipientEmail: z.string().trim().toLowerCase().email().max(254),
  message: z.string().trim().max(500).optional(),
  sendAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

module.exports = {
  addItem: z.object({ variantId: id, quantity: z.number().int().min(1).max(99).default(1), giftWrapOptionId: id.nullable().optional() }),
  updateItem: z.object({ quantity: z.number().int().min(1).max(99), giftWrapOptionId: id.nullable().optional() }),
  itemParams: z.object({ itemId: id }),
  giftCardItem,
  promoCode: z.object({ code: z.string().trim().min(1).max(64) }),
  giftCard: z.object({ code: z.string().trim().min(8).max(40) }),
  giftCardParams: z.object({ giftCardId: id }),
  quoteQuery: z.object({ deliveryMethodId: id.optional() }),
};
