'use strict';
const { z } = require('zod');

const address = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(5).max(40),
  city: z.string().trim().min(1).max(100),
  addressLine: z.string().trim().min(3).max(300),
});

module.exports = {
  quote: z.object({ deliveryMethodId: z.coerce.number().int().positive().optional(), email: z.string().email().optional() }),
  createOrder: z.object({
    pricingHash: z.string().length(64),
    paymentMethod: z.enum(['cod', 'idram', 'card']),
    deliveryMethodId: z.number().int().positive().optional(),
    address: address.optional(),
    email: z.string().trim().toLowerCase().email().max(254),
    phone: z.string().trim().min(5).max(40),
    notes: z.string().trim().max(1000).optional(),
    // Accepted legal policies: { accept: true, versions: { terms: 3, privacy: 1, … } } (the versions shown at checkout)
    legal: z.object({ accept: z.boolean(), versions: z.record(z.coerce.number().int().positive()).default({}) }).strict().optional(),
  }),
  orderNumber: z.object({ number: z.string().regex(/^#?\d{1,10}$/).transform((s) => (s.startsWith('#') ? s : `#${s.padStart(4, '0')}`)) }),
  retry: z.object({ paymentMethod: z.enum(['idram', 'card']).optional() }).default({}),
  statusQuery: z.object({ email: z.string().email().optional() }),
};
