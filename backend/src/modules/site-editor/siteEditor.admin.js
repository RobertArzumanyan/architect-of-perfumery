'use strict';
/** «Կայքի խմբագրիչ» Website Editor + Media Library admin API. Every route requires site_editor.manage. */
const service = require('./siteEditor.service');
const media = require('../admin/media.service');
const audit = require('../../services/audit');
const { one, many, q } = require('../../database/db');
const { E } = require('../../utils/errors');
const { idParam, page, offset, z } = require('../admin/admin.common');

const S = { permission: 'site_editor.manage' };
/* The media library is shared: Website Editor users and the existing content managers (content.manage) may use it. */
const MEDIA_PERMS = ['site_editor.manage', 'content.manage'];
function mediaPerm(req, _res, next) {
  if (!MEDIA_PERMS.some((p) => req.permissions && req.permissions.has(p))) return next(E.forbidden('PERMISSION_DENIED', { missing: MEDIA_PERMS }));
  next();
}
const M = 'user';

function register(api, { upload }) {
  api.get('/site-editor/draft', { summary: 'Editor draft document (admin only — never served publicly)', auth: S },
    async (_req, res) => { res.set('Cache-Control', 'no-store'); res.json(await service.getDraft()); });
  api.put('/site-editor/draft', { summary: 'Save the draft (optimistic concurrency on version)', auth: S, status: 200,
    body: z.object({ document: z.any(), version: z.number().int().positive() }) },
  async (req, res) => res.json(await service.saveDraft(req.body.document, req.body.version, req.user)));
  api.post('/site-editor/publish', { summary: 'Publish the draft as a new revision (transactional, audited, cache invalidated)', auth: S, status: 200,
    body: z.object({ note: z.string().trim().max(300).optional() }) },
  async (req, res) => res.json(await service.publish(req.body.note, req.user, req.ip)));
  api.post('/site-editor/discard', { summary: 'Discard draft changes (draft := published)', auth: S, status: 200 },
    async (req, res) => res.json(await service.discard(req.user, req.ip)));
  api.get('/site-editor/revisions', { summary: 'Publication history', auth: S }, async (_req, res) => res.json({ items: await service.revisions() }));
  api.get('/site-editor/revisions/:id', { summary: 'One published revision', auth: S, params: idParam }, async (req, res) => res.json(await service.revision(req.params.id)));
  api.post('/site-editor/revisions/:id/restore', { summary: 'Restore a revision into the draft (optionally publish it immediately)', auth: S, params: idParam, status: 200,
    body: z.object({ publish: z.boolean().default(false) }) },
  async (req, res) => res.json(await service.restore(req.params.id, req.body, req.user, req.ip)));

  /* ---------- Media library ---------- */
  const mediaQ = z.object({ q: z.string().trim().max(100).optional(), folder: z.string().max(60).optional(), page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(40) });
  api.get('/media', { summary: 'Media library (search, folder, paged)', auth: M, middleware: mediaPerm, query: mediaQ }, async (req, res) => {
    const params = []; const where = ['true'];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(url ILIKE $${params.length} OR alt_hy ILIKE $${params.length} OR alt_en ILIKE $${params.length} OR original_name ILIKE $${params.length})`); }
    if (req.query.folder) { params.push(req.query.folder); where.push(`folder = $${params.length}`); }
    const W = where.join(' AND ');
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM media WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    const rows = await many(null, `SELECT id, url, mime, width, height, alt_hy, alt_en, source, folder, size_bytes, original_name, is_placeholder, created_at
                                     FROM media WHERE ${W} ORDER BY created_at DESC, id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    const folders = (await many(null, 'SELECT DISTINCT folder FROM media WHERE folder IS NOT NULL ORDER BY 1')).map((r) => r.folder);
    res.json({ ...page(rows, total.n, req.query), folders });
  });
  api.post('/media', { summary: 'Upload an image (multipart "file"; JPEG/PNG/WebP; re-encoded to WebP, metadata stripped)', auth: M, middleware: [mediaPerm, upload.single('file')] }, async (req, res) => {
    if (!req.file) throw E.badRequest('FILE_REQUIRED');
    const folder = req.body && req.body.folder ? String(req.body.folder).slice(0, 60) : null;
    const m = await media.storeImage(req.file, req.user.id, { altEn: req.body.alt_en, altHy: req.body.alt_hy });
    const r = await one(null, 'UPDATE media SET folder = $2, original_name = $3, size_bytes = $4 WHERE id = $1 RETURNING *',
      [m.id, folder, String(req.file.originalname || '').slice(0, 200), m.size_bytes || null]);
    await audit.log(null, { actorId: req.user.id, action: 'media.upload', entity: 'media', entityId: r.id, ip: req.ip });
    res.status(201).json(r);
  });
  api.patch('/media/:id', { summary: 'Edit alt texts / folder', auth: M, middleware: mediaPerm, params: idParam,
    body: z.object({ alt_hy: z.string().max(300).nullable().optional(), alt_en: z.string().max(300).nullable().optional(), folder: z.string().max(60).nullable().optional() }) },
  async (req, res) => {
    const b = req.body;
    const r = await one(null, `UPDATE media SET alt_hy = CASE WHEN $2 THEN $3 ELSE alt_hy END, alt_en = CASE WHEN $4 THEN $5 ELSE alt_en END,
                                  folder = CASE WHEN $6 THEN $7 ELSE folder END WHERE id = $1 RETURNING *`,
    [req.params.id, 'alt_hy' in b, b.alt_hy ?? null, 'alt_en' in b, b.alt_en ?? null, 'folder' in b, b.folder ?? null]);
    if (!r) throw E.notFound('MEDIA_NOT_FOUND');
    res.json(r);
  });
  api.get('/media/:id/usage', { summary: 'Where a media file is used', auth: M, middleware: mediaPerm, params: idParam }, async (req, res) => {
    const m = await one(null, 'SELECT url FROM media WHERE id = $1', [req.params.id]);
    if (!m) throw E.notFound('MEDIA_NOT_FOUND');
    res.json({ usedIn: await service.mediaUsage(m.url) });
  });
  api.delete('/media/:id', { summary: 'Delete an unused upload (refused while referenced; Figma assets are never deleted)', auth: M, middleware: mediaPerm, params: idParam, status: 204 }, async (req, res) => {
    const m = await one(null, 'SELECT id, url, source FROM media WHERE id = $1', [req.params.id]);
    if (!m) throw E.notFound('MEDIA_NOT_FOUND');
    if (m.source !== 'upload') throw E.conflict('MEDIA_PROTECTED');
    const usedIn = await service.mediaUsage(m.url);
    if (usedIn.length) throw E.conflict('MEDIA_IN_USE', { usedIn });
    await q(null, 'DELETE FROM media WHERE id = $1', [m.id]);
    await media.removeFile(m.url).catch(() => {});
    await audit.log(null, { actorId: req.user.id, action: 'media.delete', entity: 'media', entityId: m.id, diff: { url: m.url }, ip: req.ip });
    res.status(204).end();
  });
}

module.exports = { register };
