'use strict';
const { z } = require('zod');

const csv = z.union([z.string(), z.array(z.string())]).optional()
  .transform((v) => (v === undefined ? [] : (Array.isArray(v) ? v : v.split(','))).map((s) => s.trim()).filter(Boolean));

module.exports = {
  /** Mirrors the Figma 12-Shop filters (30 Filter drawer): collection, category, gender, family, intensity, notes, price. */
  list: z.object({
    q: z.string().trim().max(100).optional(),
    collection: csv, category: csv, gender: csv, family: csv, intensity: csv, notes: csv,
    tag: z.enum(['new', 'bestseller', 'gift']).optional(),
    price_min: z.coerce.number().int().min(0).optional(),
    price_max: z.coerce.number().int().min(0).optional(),
    sort: z.enum(['newest', 'price_asc', 'price_desc', 'bestseller', 'name']).default('newest'),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(60).default(9),
  }),
  slug: z.object({ slug: z.string().min(1).max(160) }),
  suggest: z.object({ q: z.string().trim().min(1).max(100) }),
};
