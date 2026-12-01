#!/usr/bin/env node
'use strict';
/**
 * Where is an image used? Lists every reference to one media file (by URL or media id): product galleries,
 * collection covers, gift card designs, gift wrap options, payment logos, passports, homepage sections, CMS pages and
 * the Website Editor draft / published revisions. Read-only unless --detach-product is given.
 *
 *   node scripts/media-references.js /uploads/2026-11/<file>.webp
 *   node scripts/media-references.js /uploads/2026-11/<file>.webp --detach-product perfume-01
 *
 * --detach-product <slug> removes that image from ONE product's gallery (in a transaction, written to the audit
 * log). It never deletes the media file or its media-library entry, and never touches pages or the homepage:
 * replace those in the Website Editor once an approved image exists.
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const pool = require('../src/database/pool');

async function main() {
  const [ref, flag, slug] = process.argv.slice(2);
  if (!ref) { console.error('usage: node scripts/media-references.js <media url | media id> [--detach-product <product-slug>]'); process.exit(2); }
  const c = await pool.connect();
  try {
    const m = (await c.query('SELECT id, url, mime, source, original_name, created_at FROM media WHERE id::text = $1 OR url = $1', [ref])).rows[0];
    const url = m ? m.url : ref;
    console.log(m ? `media #${m.id} ${m.url} (${m.mime}, ${m.source}${m.original_name ? `, "${m.original_name}"` : ''}, ${m.created_at.toISOString()})` : `no media-library entry for ${ref}; searching content for the URL only`);
    const id = m ? m.id : -1;
    const q = async (label, sql, args) => { const rows = (await c.query(sql, args)).rows; rows.forEach((r) => console.log(`  ${label}: ${Object.values(r).join(' · ')}`)); return rows.length; };
    let n = 0;
    n += await q('product gallery', `SELECT p.slug, 'position ' || (pi.sort + 1) FROM product_images pi JOIN products p ON p.id = pi.product_id WHERE pi.media_id = $1 ORDER BY p.slug`, [id]);
    n += await q('collection cover', 'SELECT slug FROM collections WHERE cover_media_id = $1', [id]);
    n += await q('gift card design', 'SELECT key FROM gift_card_designs WHERE media_id = $1', [id]).catch(() => 0);
    n += await q('gift wrap option', 'SELECT key FROM gift_wrap_options WHERE media_id = $1', [id]).catch(() => 0);
    n += await q('payment logo', 'SELECT key FROM payment_brands WHERE media_id = $1', [id]).catch(() => 0);
    n += await q('scent passport', 'SELECT id FROM scent_passports WHERE photo_media_id = $1', [id]).catch(() => 0);
    const like = `%${url.replace(/[%_\\]/g, (x) => `\\${x}`)}%`;
    n += await q('homepage section', 'SELECT theme, key FROM homepage_sections WHERE config::text LIKE $1', [like]);
    n += await q('homepage section text', 'SELECT s.theme, s.key, t.locale FROM homepage_section_translations t JOIN homepage_sections s ON s.id = t.section_id WHERE t.content::text LIKE $1', [like]);
    n += await q('CMS page', 'SELECT p.slug, t.locale FROM cms_page_translations t JOIN cms_pages p ON p.id = t.page_id WHERE t.body::text LIKE $1', [like]);
    n += await q('Website Editor draft', "SELECT 'draft' FROM site_editor_draft WHERE document::text LIKE $1", [like]).catch(() => 0);
    n += await q('Website Editor revision', 'SELECT id, published_at FROM site_editor_revisions WHERE document::text LIKE $1 ORDER BY id DESC LIMIT 5', [like]).catch(() => 0);
    console.log(n ? `${n} reference(s)` : 'no references');

    if (flag === '--detach-product') {
      if (!m || !slug) { console.error('--detach-product needs an existing media entry and a product slug'); process.exit(2); }
      await c.query('BEGIN');
      const del = await c.query(`DELETE FROM product_images pi USING products p WHERE p.id = pi.product_id AND p.slug = $1 AND pi.media_id = $2 RETURNING pi.id`, [slug, m.id]);
      if (del.rowCount) {
        await c.query(`INSERT INTO audit_log (actor_user_id, action, entity, entity_id, diff) VALUES (NULL, 'product.image_detach', 'products', $1, $2)`, [slug, JSON.stringify({ media_id: m.id, url: m.url, reason: 'unapproved image' })]);
      }
      await c.query('COMMIT');
      console.log(del.rowCount ? `detached from ${slug}'s gallery (the file and media-library entry are kept)` : `${slug} does not use this image`);
    }
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); await pool.end(); }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
