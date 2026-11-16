'use strict';
/** A3 Website content (CMS pages), A4 Homepage management, media library. */
const { one, many, q, withTransaction } = require('../../database/db');
const audit = require('../../services/audit');
const { E } = require('../../utils/errors');
const { listQuery, idParam, page, offset, z } = require('./admin.common');

const C = { permission: 'content.manage' };
const pageTr = z.object({ title: z.string().max(300), body: z.any(), seo_title: z.string().max(300).nullable(), seo_description: z.string().max(500).nullable() }).partial();

async function pageDetail(id) {
  const p = await one(null, 'SELECT * FROM cms_pages WHERE id = $1', [id]);
  if (!p) throw E.notFound('PAGE_NOT_FOUND');
  const tr = await many(null, 'SELECT locale, title, body, seo_title, seo_description FROM cms_page_translations WHERE page_id = $1', [id]);
  return { ...p, translations: Object.fromEntries(tr.map(({ locale, ...t }) => [locale, t])) };
}

function register(api) {
  api.get('/pages', { summary: 'A3 Website content pages', auth: C, query: listQuery }, async (req, res) => {
    const params = [req.locale]; const where = ['true'];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(p.slug ILIKE $${params.length} OR t.title ILIKE $${params.length})`); }
    if (req.query.status) { params.push(req.query.status); where.push(`p.status = $${params.length}`); }
    const W = where.join(' AND ');
    const base = `FROM cms_pages p LEFT JOIN cms_page_translations t ON t.page_id = p.id AND t.locale = $1 LEFT JOIN cms_page_translations te ON te.page_id = p.id AND te.locale = 'en'`;
    const total = await one(null, `SELECT COUNT(*)::int AS n ${base} WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    res.json(page(await many(null, `SELECT p.id, p.slug, p.template, p.status, p.is_placeholder, p.updated_at, COALESCE(t.title, te.title) AS title,
        (SELECT array_agg(locale) FROM cms_page_translations x WHERE x.page_id = p.id) AS locales ${base} WHERE ${W} ORDER BY p.slug LIMIT $${params.length - 1} OFFSET $${params.length}`, params), total.n, req.query));
  });
  api.get('/pages/:id', { summary: 'CMS page with EN/HY translations', auth: C, params: idParam }, async (req, res) => res.json(await pageDetail(req.params.id)));
  api.post('/pages', { summary: 'A3 "New page"', auth: C, body: z.object({ slug: z.string().regex(/^[a-z0-9-]+$/).max(120),
    template: z.enum(['policy', 'maison', 'architect', 'iaapf', 'arsenyan', 'scent_passport_info', 'laboratory_info']), translations: z.object({ en: pageTr, hy: pageTr.optional() }) }) }, async (req, res) => {
    const id = await withTransaction(async (c) => {
      const p = await one(c, "INSERT INTO cms_pages (slug, template, status, updated_by) VALUES ($1,$2,'draft',$3) RETURNING id", [req.body.slug, req.body.template, req.user.id]);
      for (const [locale, t] of Object.entries(req.body.translations)) if (t) await q(c, 'INSERT INTO cms_page_translations (page_id, locale, title, body, seo_title, seo_description) VALUES ($1,$2,$3,$4,$5,$6)', [p.id, locale, t.title || '', t.body || {}, t.seo_title || null, t.seo_description || null]);
      await audit.log(c, { actorId: req.user.id, action: 'page.create', entity: 'cms_pages', entityId: p.id, ip: req.ip });
      return p.id;
    });
    res.status(201).json(await pageDetail(id));
  });
  api.patch('/pages/:id', { summary: 'Edit page content (EN/HY); replacing text clears the placeholder flag', auth: C, params: idParam,
    body: z.object({ translations: z.object({ en: pageTr.optional(), hy: pageTr.optional() }).optional(), is_placeholder: z.boolean().optional() }) }, async (req, res) => {
    await withTransaction(async (c) => {
      for (const [locale, t] of Object.entries(req.body.translations || {})) {
        if (!t) continue;
        await q(c, `INSERT INTO cms_page_translations (page_id, locale, title, body, seo_title, seo_description) VALUES ($1,$2,COALESCE($3,''),COALESCE($4,'{}'::jsonb),$5,$6)
                    ON CONFLICT (page_id, locale) DO UPDATE SET title = COALESCE($3, cms_page_translations.title), body = COALESCE($4, cms_page_translations.body),
                    seo_title = COALESCE($5, cms_page_translations.seo_title), seo_description = COALESCE($6, cms_page_translations.seo_description)`,
        [req.params.id, locale, t.title ?? null, t.body ?? null, t.seo_title ?? null, t.seo_description ?? null]);
      }
      await q(c, 'UPDATE cms_pages SET updated_by = $2, is_placeholder = COALESCE($3, is_placeholder), updated_at = now() WHERE id = $1', [req.params.id, req.user.id, req.body.is_placeholder ?? null]);
      await audit.log(c, { actorId: req.user.id, action: 'page.update', entity: 'cms_pages', entityId: req.params.id, ip: req.ip });
    });
    res.json(await pageDetail(req.params.id));
  });
  api.post('/pages/:id/publish', { summary: 'Publish / unpublish a page', auth: C, params: idParam, status: 200, body: z.object({ published: z.boolean() }) }, async (req, res) => {
    const r = await one(null, "UPDATE cms_pages SET status = CASE WHEN $2 THEN 'published' ELSE 'draft' END WHERE id = $1 RETURNING id, status", [req.params.id, req.body.published]);
    if (!r) throw E.notFound('PAGE_NOT_FOUND');
    await audit.log(null, { actorId: req.user.id, action: 'page.publish', entity: 'cms_pages', entityId: r.id, diff: req.body, ip: req.ip });
    res.json(r);
  });

  // A4 Homepage management (sections per theme, in Figma order)
  api.get('/homepage', { summary: 'A4 Homepage sections of a theme', auth: C, query: z.object({ theme: z.enum(['regular', 'christmas']).default('regular') }) }, async (req, res) => {
    const sections = await many(null, 'SELECT id, key, sort, is_visible, config, is_placeholder FROM homepage_sections WHERE theme = $1 ORDER BY sort', [req.query.theme]);
    const tr = await many(null, 'SELECT section_id, locale, content FROM homepage_section_translations WHERE section_id = ANY($1)', [sections.map((s) => s.id)]);
    res.json({ theme: req.query.theme, sections: sections.map((s) => ({ ...s, translations: Object.fromEntries(tr.filter((t) => t.section_id === s.id).map((t) => [t.locale, t.content])) })) });
  });
  api.patch('/homepage/sections/:id', { summary: 'A4 "Edit" a homepage section (visibility, config, EN/HY content)', auth: C, params: idParam,
    body: z.object({ is_visible: z.boolean().optional(), config: z.record(z.any()).optional(), translations: z.object({ en: z.record(z.any()).optional(), hy: z.record(z.any()).optional() }).optional(), is_placeholder: z.boolean().optional() }) }, async (req, res) => {
    await withTransaction(async (c) => {
      const r = await one(c, 'UPDATE homepage_sections SET is_visible = COALESCE($2, is_visible), config = COALESCE($3, config), is_placeholder = COALESCE($4, is_placeholder) WHERE id = $1 RETURNING id',
        [req.params.id, req.body.is_visible ?? null, req.body.config ?? null, req.body.is_placeholder ?? null]);
      if (!r) throw E.notFound('SECTION_NOT_FOUND');
      for (const [locale, content] of Object.entries(req.body.translations || {})) if (content) await q(c, `INSERT INTO homepage_section_translations (section_id, locale, content) VALUES ($1,$2,$3)
          ON CONFLICT (section_id, locale) DO UPDATE SET content = homepage_section_translations.content || EXCLUDED.content`, [req.params.id, locale, content]);
      await audit.log(c, { actorId: req.user.id, action: 'homepage.section', entity: 'homepage_sections', entityId: req.params.id, ip: req.ip });
    });
    res.json(await one(null, 'SELECT * FROM homepage_sections WHERE id = $1', [req.params.id]));
  });
  api.put('/homepage/order', { summary: 'Reorder homepage sections of a theme (one transaction; deferrable unique)', auth: C, status: 200,
    body: z.object({ theme: z.enum(['regular', 'christmas']), sectionIds: z.array(z.number().int().positive()).min(1) }) }, async (req, res) => {
    await withTransaction(async (c) => {
      for (const [i, id] of req.body.sectionIds.entries()) await q(c, 'UPDATE homepage_sections SET sort = $3 WHERE id = $1 AND theme = $2', [id, req.body.theme, i + 1]);
      await audit.log(c, { actorId: req.user.id, action: 'homepage.order', entity: 'homepage_sections', diff: req.body, ip: req.ip });
    });
    res.json({ ok: true });
  });
}

module.exports = { register };
