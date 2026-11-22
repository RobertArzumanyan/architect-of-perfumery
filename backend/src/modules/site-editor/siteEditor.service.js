'use strict';
/**
 * Visual Website Editor: one shared draft → publish → immutable revisions (Phase "CMS").
 * Visitors read the latest revision only; drafts never leave the admin API.
 */
const { one, many, q, withTransaction } = require('../../database/db');
const audit = require('../../services/audit');
const themeCache = require('../settings/theme.cache');
const schema = require('./siteEditor.schema');
const { E } = require('../../utils/errors');

const clean = (doc) => ({ ...schema.EMPTY, ...(doc || {}) });
const counts = (d) => ({ text: Object.keys(d.text || {}).length, images: Object.keys(d.images || {}).length, styles: Object.keys(d.styles || {}).length,
  tokens: Object.values(d.tokens || {}).reduce((n, s) => n + Object.keys(s || {}).length, 0) });

async function latestRevision(client) {
  return one(client, 'SELECT id, document, published_at FROM site_editor_revisions ORDER BY id DESC LIMIT 1');
}

async function getDraft() {
  const d = await one(null, `SELECT d.document, d.version, d.base_revision_id, d.updated_at, u.email AS updated_by_email
                               FROM site_editor_draft d LEFT JOIN users u ON u.id = d.updated_by WHERE d.id = 1`);
  const live = await latestRevision(null);
  const document = clean(d.document);
  const published = clean(live && live.document);
  return {
    document, version: d.version, updatedAt: d.updated_at, updatedBy: d.updated_by_email,
    publishedRevisionId: live ? live.id : null, publishedAt: live ? live.published_at : null,
    dirty: JSON.stringify(document) !== JSON.stringify(published), counts: counts(document),
  };
}

/** Optimistic concurrency: the client sends the version it edited; a stale save is refused (409). */
async function saveDraft(document, version, actor) {
  const parsed = schema.document.safeParse(document);
  if (!parsed.success) throw E.validation(parsed.error.issues.slice(0, 20).map((i) => ({ in: 'body', path: ['document', ...i.path].join('.'), code: i.code, message: i.message })));
  const r = await one(null, `UPDATE site_editor_draft SET document = $1, version = version + 1, updated_by = $3, updated_at = now()
                              WHERE id = 1 AND version = $2 RETURNING version, updated_at`, [parsed.data, version, actor.id]);
  if (!r) throw E.conflict('DRAFT_VERSION_CONFLICT', { current: (await one(null, 'SELECT version FROM site_editor_draft WHERE id = 1')).version });
  return { version: r.version, updatedAt: r.updated_at };
}

async function bumpContentVersion(c) {
  const s = await one(c, 'UPDATE site_settings SET content_version = content_version + 1 WHERE id = 1 RETURNING content_version, theme_version');
  await q(c, 'SELECT pg_notify($1, $2)', ['theme_changed', String(s.theme_version)]); // existing listener refreshes the cache on COMMIT
  return s.content_version;
}

/** Transactional publish: draft → new immutable revision; cache invalidated; audited. */
async function publish(note, actor, ip, { restoredFrom = null } = {}) {
  const result = await withTransaction(async (c) => {
    const d = await one(c, 'SELECT document FROM site_editor_draft WHERE id = 1 FOR UPDATE');
    const parsed = schema.document.safeParse(d.document);
    if (!parsed.success) throw E.validation([{ in: 'body', path: 'document', code: 'custom', message: 'draft is invalid' }]);
    const rev = await one(c, `INSERT INTO site_editor_revisions (document, note, published_by, restored_from) VALUES ($1,$2,$3,$4) RETURNING id, published_at`,
      [parsed.data, note || null, actor.id, restoredFrom]);
    await q(c, 'UPDATE site_editor_draft SET base_revision_id = $1 WHERE id = 1', [rev.id]);
    const contentVersion = await bumpContentVersion(c);
    await audit.log(c, { actorId: actor.id, action: 'site_editor.publish', entity: 'site_editor_revisions', entityId: rev.id, diff: { note: note || null, counts: counts(parsed.data), restoredFrom }, ip });
    return { revisionId: rev.id, publishedAt: rev.published_at, contentVersion };
  });
  await themeCache.refresh();
  cache.clear();
  return result;
}

/** Draft := last published document (or empty). */
async function discard(actor, ip) {
  return withTransaction(async (c) => {
    const live = await latestRevision(c);
    const r = await one(c, `UPDATE site_editor_draft SET document = $1, version = version + 1, updated_by = $2, updated_at = now(), base_revision_id = $3
                              WHERE id = 1 RETURNING version`, [clean(live && live.document), actor.id, live ? live.id : null]);
    await audit.log(c, { actorId: actor.id, action: 'site_editor.discard', entity: 'site_editor_draft', entityId: 1, ip });
    return { version: r.version };
  });
}

const revisions = () => many(null, `
  SELECT r.id, r.note, r.published_at, r.restored_from, u.email AS published_by,
         (SELECT COUNT(*) FROM jsonb_object_keys(r.document->'text'))::int AS texts,
         (SELECT COUNT(*) FROM jsonb_object_keys(r.document->'images'))::int AS images,
         (SELECT COUNT(*) FROM jsonb_object_keys(r.document->'styles'))::int AS styles
    FROM site_editor_revisions r LEFT JOIN users u ON u.id = r.published_by ORDER BY r.id DESC LIMIT 100`);

async function revision(id) {
  const r = await one(null, 'SELECT id, document, note, published_at FROM site_editor_revisions WHERE id = $1', [id]);
  if (!r) throw E.notFound('REVISION_NOT_FOUND');
  return { ...r, document: clean(r.document) };
}

/** Restore: copy a revision into the draft; optionally publish it right away as a new revision. */
async function restore(id, { publish: andPublish = false } = {}, actor, ip) {
  const r = await revision(id);
  await withTransaction(async (c) => {
    await q(c, 'UPDATE site_editor_draft SET document = $1, version = version + 1, updated_by = $2, updated_at = now() WHERE id = 1', [r.document, actor.id]);
    await audit.log(c, { actorId: actor.id, action: 'site_editor.restore', entity: 'site_editor_revisions', entityId: id, ip });
  });
  if (andPublish) return { restored: id, ...(await publish(`Restored revision #${id}`, actor, ip, { restoredFrom: id })) };
  return { restored: id, version: (await one(null, 'SELECT version FROM site_editor_draft WHERE id = 1')).version };
}

/* ---------- Public: latest revision only, per locale, cached by content version ---------- */
const cache = new Map(); // `${contentVersion}:${locale}` → view
async function publicContent(locale) {
  const { contentVersion } = await themeCache.current();
  const k = `${contentVersion}:${locale}`;
  if (!cache.has(k)) {
    const live = await latestRevision(null);
    if (cache.size > 20) cache.clear();
    cache.set(k, { version: contentVersion, revisionId: live ? live.id : null, ...schema.publicView(live && live.document, locale) });
  }
  return cache.get(k);
}

/* ---------- Media usage (never delete what published or draft content still references) ---------- */
async function mediaUsage(url) {
  const docs = await many(null, `SELECT document FROM site_editor_draft UNION ALL (SELECT document FROM site_editor_revisions ORDER BY id DESC LIMIT 1)`);
  const where = [];
  for (const d of docs) if (schema.mediaUrls(d.document).has(url)) where.push('website editor');
  const db = await one(null, `SELECT
      (SELECT COUNT(*) FROM product_images pi JOIN media m ON m.id = pi.media_id WHERE m.url = $1)::int AS products,
      (SELECT COUNT(*) FROM collections c JOIN media m ON m.id = c.cover_media_id WHERE m.url = $1)::int AS collections,
      (SELECT COUNT(*) FROM cms_page_translations WHERE body::text LIKE '%' || $1 || '%')::int AS pages,
      (SELECT COUNT(*) FROM homepage_sections s LEFT JOIN homepage_section_translations t ON t.section_id = s.id
        WHERE s.config::text LIKE '%' || $1 || '%' OR t.content::text LIKE '%' || $1 || '%')::int AS homepage`, [url]);
  for (const [k, n] of Object.entries(db)) if (n > 0) where.push(k);
  return [...new Set(where)];
}

module.exports = { getDraft, saveDraft, publish, discard, revisions, revision, restore, publicContent, mediaUsage };
