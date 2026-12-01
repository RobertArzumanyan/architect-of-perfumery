'use strict';
const { z } = require('zod');

const id = z.coerce.number().int().positive();
const address = z.object({
  label: z.string().trim().max(60).optional(),
  firstName: z.string().trim().min(1).max(100), lastName: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(5).max(40), city: z.string().trim().min(1).max(100),
  addressLine: z.string().trim().min(3).max(300), isDefault: z.boolean().optional(),
});

module.exports = {
  profile: z.object({
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().min(1).max(100).optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  }),
  settings: z.object({
    notifyEmail: z.boolean().optional(), notifySms: z.boolean().optional(),
    newsletter: z.boolean().optional(), holidayOffers: z.boolean().optional(),
    locale: z.enum(['en', 'hy', 'ru']).optional(),
  }),
  password: z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(8).max(200) }),
  deleteAccount: z.object({ password: z.string().min(1).max(200) }),
  address, addressPatch: address.partial(), idParam: z.object({ id }),
  orderParam: z.object({ number: z.string().regex(/^#?\d{1,10}$/).transform((s) => (s.startsWith('#') ? s : `#${s.padStart(4, '0')}`)) }),
  claimGiftCard: z.object({ code: z.string().trim().min(8).max(40) }),
  page: z.object({ page: z.coerce.number().int().min(1).default(1), page_size: z.coerce.number().int().min(1).max(50).default(10) }),
};
