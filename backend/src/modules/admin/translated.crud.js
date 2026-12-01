'use strict';
/**
 * Generic CRUD for simple translated entities (collections, categories, scent families, notes …)
 * so the same logic is not duplicated per table. Deletion becomes deactivation when the row is
 * referenced (Phase 2 §L).
 */
const { one, many, q, withTransaction } = require('../../database/db');
const audit = require('../../services/audit');
const { E } = require('../../utils/errors');
const { listQuery, idParam, page, offset, z } = require('./admin.common');

function mount(api, { path, table, tr, fk, permission, fields, trFields, summary }) {
  const P = { permission };
  const body = z.object({
    ...fields,
    translations: z.object(Object.fromEntries(['en', 'hy', 'ru'].map((l) => [l, z.object(trFields).partial().optional()]))).optional(),
  });

  async function saveTranslations(c, id, translations) {
    for (const [locale, t] of Object.entries(translations || {})) {
      if (!t || !Object.keys(t).length) continue;
      const cols = Object.keys(t);
      await q(c, `INSERT INTO ${tr} (${fk}, locale, ${cols.join(',')}) VALUES ($1,$2,${cols.map((_, i) => `$${i + 3}`).join(',')})
                  ON CONFLICT (${fk}, locale) DO UPDATE SET ${cols.map((col) => `${col} = EXCLUDED.${col}`).join(',')}`, [id, locale, ...cols.map((col) => t[col])]);
    }
  }
  const getOne = async (id) => {
    const row = await one(null, `SELECT * FROM ${table} WHERE id = $1`, [id]);
    if (!row) throw E.notFound('NOT_FOUND');
    const trs = await many(null, `SELECT * FROM ${tr} WHERE ${fk} = $1`, [id]);
    return { ...row, translations: Object.fromEntries(trs.map(({ [fk]: _, locale, ...t }) => [locale, t])) };
  };

  api.get(path, { summary: `${summary} list`, auth: P, query: listQuery }, async (req, res) => {
    const params = [req.locale]; let where = 'true';
    if (req.query.q) { params.push(`%${req.query.q}%`); where = `(t.name ILIKE $2 OR te.name ILIKE $2 OR x.${Object.keys(fields).includes('slug') ? 'slug' : 'key'} ILIKE $2)`; }
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM ${table} x LEFT JOIN ${tr} t ON t.${fk} = x.id AND t.locale = $1 LEFT JOIN ${tr} te ON te.${fk} = x.id AND te.locale = 'en' WHERE ${where}`, params);
    params.push(req.query.page_size, offset(req.query));
    const rows = await many(null, `SELECT x.*, COALESCE(t.name, te.name) AS name FROM ${table} x
        LEFT JOIN ${tr} t ON t.${fk} = x.id AND t.locale = $1 LEFT JOIN ${tr} te ON te.${fk} = x.id AND te.locale = 'en'
       WHERE ${where} ORDER BY ${'sort' in fields ? 'x.sort, ' : ''}x.id LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json(page(rows, total.n, req.query));
  });
  api.get(`${path}/:id`, { summary: `${summary} detail`, auth: P, params: idParam }, async (req, res) => res.json(await getOne(req.params.id)));
  api.post(path, { summary: `Create ${summary.toLowerCase()}`, auth: P, body }, async (req, res) => {
    const { translations, ...cols } = req.body;
    const id = await withTransaction(async (c) => {
      const keys = Object.keys(cols);
      const row = await one(c, `INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, keys.map((k) => cols[k]));
      await saveTranslations(c, row.id, translations);
      await audit.log(c, { actorId: req.user.id, action: `${table}.create`, entity: table, entityId: row.id, diff: req.body, ip: req.ip });
      return row.id;
    });
    res.status(201).json(await getOne(id));
  });
  api.patch(`${path}/:id`, { summary: `Update ${summary.toLowerCase()}`, auth: P, params: idParam, body: body.partial() }, async (req, res) => {
    const { translations, ...cols } = req.body;
    await withTransaction(async (c) => {
      const keys = Object.keys(cols);
      if (keys.length) {
        const r = await one(c, `UPDATE ${table} SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(',')} WHERE id = $1 RETURNING id`, [req.params.id, ...keys.map((k) => cols[k])]);
        if (!r) throw E.notFound('NOT_FOUND');
      }
      await saveTranslations(c, req.params.id, translations);
      await audit.log(c, { actorId: req.user.id, action: `${table}.update`, entity: table, entityId: req.params.id, diff: req.body, ip: req.ip });
    });
    res.json(await getOne(req.params.id));
  });
  api.delete(`${path}/:id`, { summary: `Delete ${summary.toLowerCase()} (deactivated instead if in use)`, auth: P, params: idParam }, async (req, res) => {
    const result = await withTransaction(async (c) => {
      await q(c, 'SAVEPOINT del');
      try {
        const r = await one(c, `DELETE FROM ${table} WHERE id = $1 RETURNING id`, [req.params.id]);
        if (!r) throw E.notFound('NOT_FOUND');
        await audit.log(c, { actorId: req.user.id, action: `${table}.delete`, entity: table, entityId: req.params.id, ip: req.ip });
        return { deleted: true };
      } catch (e) {
        if (e.code !== '23503' || !('is_active' in fields)) throw e;
        await q(c, 'ROLLBACK TO SAVEPOINT del');
        await q(c, `UPDATE ${table} SET is_active = false WHERE id = $1`, [req.params.id]);
        await audit.log(c, { actorId: req.user.id, action: `${table}.deactivate`, entity: table, entityId: req.params.id, ip: req.ip });
        return { deleted: false, deactivated: true, reason: 'REFERENCED' };
      }
    });
    res.json(result);
  });
}

module.exports = { mount };
