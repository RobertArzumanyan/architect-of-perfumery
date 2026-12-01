// READ-ONLY: lists every product/collection/page/homepage image reference so approved assets can be supplied in one batch.
'use strict';
const path = require('path'); const fs = require('fs');
const backend = path.resolve(__dirname, '..', 'backend');
require(path.join(backend, 'node_modules', 'dotenv')).config({ path: path.join(backend, '.env') });
const { Client } = require(path.join(backend, 'node_modules', 'pg'));
const host = new URL(process.env.DATABASE_URL).hostname;
if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) { console.log('ABORT: database host is not local'); process.exit(2); }
const uploadDir = path.resolve(backend, process.env.UPLOAD_DIR || 'uploads');
const exists = (url) => {
  if (url.startsWith('/uploads/')) return fs.existsSync(path.join(uploadDir, url.slice(9)));
  if (url.startsWith('/assets/')) return fs.existsSync(path.resolve(__dirname, '..', 'frontend', 'public', url.slice(1)));
  return null;
};
const urlsIn = (v) => [...new Set((JSON.stringify(v || '').match(/\/(uploads|assets)\/[A-Za-z0-9_.\-/]+/g) || []))];
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
  const q = async (s, a) => (await c.query(s, a)).rows;
  await c.query('BEGIN READ ONLY');
  const media = await q('SELECT id, url, is_placeholder, source, original_name FROM media');
  const byUrl = new Map(media.map((m) => [m.url, m]));
  const flag = (url) => { const m = byUrl.get(url); const f = []; if (!m) f.push('not-in-media-library'); else { if (m.is_placeholder) f.push('PLACEHOLDER'); if (m.original_name) f.push(`file "${m.original_name}"`); } const e = exists(url); if (e === false) f.push('FILE MISSING ON DISK'); return f.join(', '); };
  const out = [];
  const P = (s = '') => out.push(s);
  P(`Media report — ${new Date().toISOString()} — database ${new URL(process.env.DATABASE_URL).pathname.slice(1)} on ${host} (read-only)`);

  P('\n## Products'); 
  const prods = await q(`SELECT p.id, p.slug, p.status, p.is_placeholder, COALESCE(te.name, '') AS name,
      COALESCE((SELECT string_agg(ct.name, ' / ' ORDER BY ct.name) FROM product_collections pc JOIN collection_translations ct ON ct.collection_id = pc.collection_id AND ct.locale = 'en' WHERE pc.product_id = p.id), '') AS collections
    FROM products p LEFT JOIN product_translations te ON te.product_id = p.id AND te.locale = 'en' ORDER BY p.slug`);
  const imgs = await q('SELECT pi.product_id, m.url FROM product_images pi JOIN media m ON m.id = pi.media_id ORDER BY pi.product_id, pi.sort, pi.id');
  const useCount = new Map(); for (const i of imgs) useCount.set(i.url, (useCount.get(i.url) || 0) + 1);
  for (const p of prods) {
    const mine = imgs.filter((i) => i.product_id === p.id);
    P(`- ${p.slug} [${p.status}${p.is_placeholder ? ', placeholder product' : ''}] "${p.name}" — collections: ${p.collections || 'NONE'} — ${mine.length} image(s)${mine.length ? '' : '  << NO IMAGES'}`);
    for (const i of mine) P(`    ${i.url}  ${[flag(i.url), useCount.get(i.url) > 1 ? `SHARED with ${useCount.get(i.url) - 1} other product(s)` : ''].filter(Boolean).join(', ')}`);
  }

  P('\n## Collections (brand pages need a brand → collection mapping)');
  for (const r of await q(`SELECT c.slug, c.is_active, c.is_placeholder, COALESCE(t.name,'') AS name, m.url,
      (SELECT count(*) FROM product_collections pc WHERE pc.collection_id = c.id)::int AS n
      FROM collections c LEFT JOIN collection_translations t ON t.collection_id = c.id AND t.locale = 'en' LEFT JOIN media m ON m.id = c.cover_media_id ORDER BY c.sort, c.slug`))
    P(`- ${r.slug} "${r.name}" active=${r.is_active} products=${r.n} cover=${r.url ? `${r.url} ${flag(r.url)}` : 'NONE'}${r.is_placeholder ? ' (placeholder collection)' : ''}`);

  P('\n## Homepage sections');
  for (const r of await q(`SELECT s.theme, s.key, s.is_visible, s.is_placeholder, s.config, (SELECT json_agg(t.content) FROM homepage_section_translations t WHERE t.section_id = s.id) AS tr FROM homepage_sections s ORDER BY s.theme, s.sort`)) {
    const u = urlsIn([r.config, r.tr]);
    P(`- ${r.theme}/${r.key} visible=${r.is_visible}${r.is_placeholder ? ' (placeholder)' : ''}${u.length ? '' : ' — no images'}`);
    for (const x of u) P(`    ${x}  ${flag(x)}`);
  }

  P('\n## CMS pages (incl. brand pages)');
  for (const r of await q(`SELECT p.slug, json_agg(t.body) AS b FROM cms_pages p LEFT JOIN cms_page_translations t ON t.page_id = p.id GROUP BY p.slug ORDER BY p.slug`).catch(() => [])) {
    const u = urlsIn(r.b); P(`- /${r.slug}${u.length ? '' : ' — no images in content'}`); for (const x of u) P(`    ${x}  ${flag(x)}`);
  }

  P('\n## Website editor (published revision) image overrides');
  const rev = (await q('SELECT id, document FROM site_editor_revisions ORDER BY id DESC LIMIT 1'))[0];
  if (!rev) P('- none published');
  else for (const [k, v] of Object.entries(rev.document.images || {})) if (v.src) P(`- ${k} → ${v.src}  ${flag(v.src)}`);

  P('\n## Media library summary');
  P(`- ${media.length} entries, ${media.filter((m) => m.is_placeholder).length} marked placeholder, ${media.filter((m) => exists(m.url) === false).length} with the file missing on disk`);
  for (const m of media.filter((m) => m.source === 'upload')) P(`  upload #${m.id} ${m.url} ${m.original_name ? `"${m.original_name}"` : ''} used by ${useCount.get(m.url) || 0} product(s)`);
  await c.query('ROLLBACK'); await c.end();
  fs.writeFileSync(path.join(__dirname, '05-media-report.txt'), out.join('\n'), 'utf8');
  console.log(`written ${out.length} lines`);
})().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
