'use strict';
const { z } = require('zod');

/** Shared admin list query: search, status, pagination (Figma admin tables: "Ցուցադրված է 1–2", "‹ 1 2 3 ›"). */
const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.string().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});
const idParam = z.object({ id: z.coerce.number().int().positive() });
const translations = z.object({ en: z.record(z.any()).optional(), hy: z.record(z.any()).optional() });

const page = (rows, total, query) => ({ items: rows, total, page: query.page, pageSize: query.page_size, totalPages: Math.max(1, Math.ceil(total / query.page_size)) });
const offset = (query) => (query.page - 1) * query.page_size;

module.exports = { listQuery, idParam, translations, page, offset, z };
