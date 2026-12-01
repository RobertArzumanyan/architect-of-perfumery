'use strict';
/**
 * Legal policies (versioned, Armenian / Russian / English), the business profile, payment-system logos and the
 * recorded acceptance of policies for orders and bookings (bank VPOS compliance).
 */
const { one, many, withTransaction } = require('../../database/db');
const audit = require('../../services/audit');
const env = require('../../config/env');
const { E } = require('../../utils/errors');
const logger = require('../../config/logger');
const tokens = require('./legal.tokens');
const DEFAULTS = require('./legal.defaults');

const KEYS = ['terms', 'privacy', 'personal-data', 'cancellation', 'returns', 'delivery'];
const LOCALES = tokens.LOCALES;
/** Policies a customer accepts when placing an order / sending a booking request. */
const ACCEPTANCE_SETS = {
  order: ['terms', 'privacy', 'personal-data', 'cancellation', 'returns', 'delivery'],
  booking: ['terms', 'privacy', 'personal-data', 'cancellation', 'delivery'],
};

/* ------------------------------------------------------------------ drafts */

/** First visit of Admin → Legal: creates version 1 drafts from the built-in texts (never overwrites anything). */
async function ensureDrafts(actorId = null) {
  for (const key of KEYS) {
    await one(null, `INSERT INTO legal_policy_versions (policy_key, version, status, content, change_note, created_by, updated_by)
                     SELECT $1, 1, 'draft', $2, 'Initial draft (requires owner and legal review)', $3, $3
                      WHERE NOT EXISTS (SELECT 1 FROM legal_policy_versions WHERE policy_key = $1)
                     ON CONFLICT DO NOTHING RETURNING id`, [key, DEFAULTS[key], actorId]);
  }
}

/** Structural checks shared by save and publish: every language complete, same number of sections. */
function structureProblems(content) {
  const problems = [];
  const counts = LOCALES.map((l) => ((content[l] && content[l].sections) || []).length);
  for (const l of LOCALES) {
    const c = content[l];
    if (!c || !c.title || !String(c.title).trim()) problems.push({ locale: l, code: 'TITLE_MISSING' });
    if (!c || !Array.isArray(c.sections) || !c.sections.length) { problems.push({ locale: l, code: 'NO_SECTIONS' }); continue; }
    c.sections.forEach((s, i) => {
      if (!s.title || !String(s.title).trim()) problems.push({ locale: l, code: 'SECTION_TITLE_MISSING', section: i + 1 });
      if (!s.body || !String(s.body).trim()) problems.push({ locale: l, code: 'SECTION_BODY_MISSING', section: i + 1 });
    });
  }
  if (new Set(counts).size > 1) problems.push({ code: 'SECTION_COUNT_MISMATCH', counts: Object.fromEntries(LOCALES.map((l, i) => [l, counts[i]])) });
  const unknown = tokens.usedTokens(content).filter((t) => !tokens.TOKENS[t]);
  if (unknown.length) problems.push({ code: 'UNKNOWN_TOKENS', tokens: unknown });
  // The token sets must be the same in every language (equivalent information).
  const per = LOCALES.map((l) => new Set(tokens.usedTokens({ [l]: content[l] || {} })));
  const all = new Set(per.flatMap((s) => [...s]));
  const uneven = [...all].filter((t) => per.some((s) => !s.has(t)));
  if (uneven.length) problems.push({ code: 'TOKENS_DIFFER_BETWEEN_LANGUAGES', tokens: uneven });
  return problems;
}

const userName = "COALESCE(NULLIF(TRIM(COALESCE(u.first_name,'') || ' ' || COALESCE(u.last_name,'')), ''), u.email)";

async function adminList() {
  const ctx = await tokens.context();
  const rows = await many(null, `
    SELECT p.key, p.sort,
           pub.version AS published_version, pub.published_at, pub.content->'hy'->>'title' AS published_title_hy,
           d.version AS draft_version, d.updated_at AS draft_updated_at, d.content AS draft_content
      FROM legal_policies p
      LEFT JOIN legal_policy_versions pub ON pub.policy_key = p.key AND pub.status = 'published'
      LEFT JOIN legal_policy_versions d ON d.policy_key = p.key AND d.status = 'draft'
     ORDER BY p.sort`);
  return rows.map((r) => {
    const draft = r.draft_content ? { version: r.draft_version, updatedAt: r.draft_updated_at, title: r.draft_content.hy && r.draft_content.hy.title,
      problems: structureProblems(r.draft_content), missing: dedupeMissing(tokens.render(r.draft_content, ctx).missing) } : null;
    return { key: r.key, published: r.published_version ? { version: r.published_version, publishedAt: r.published_at } : null, draft };
  });
}

/** One entry per token (with the languages where it is missing). */
function dedupeMissing(missing) {
  const m = new Map();
  for (const x of missing) { const e = m.get(x.token) || { token: x.token, label: x.label, source: x.source, locales: [] }; if (!e.locales.includes(x.locale)) e.locales.push(x.locale); m.set(x.token, e); }
  return [...m.values()];
}

function assertKey(key) { if (!KEYS.includes(key)) throw E.notFound('POLICY_NOT_FOUND'); }

async function adminGet(key) {
  assertKey(key);
  const versions = await many(null, `
    SELECT v.id, v.version, v.status, v.change_note, v.created_at, v.updated_at, v.published_at, ${userName} AS published_by_name
      FROM legal_policy_versions v LEFT JOIN users u ON u.id = v.published_by
     WHERE v.policy_key = $1 ORDER BY v.version DESC`, [key]);
  const draft = await one(null, "SELECT version, content, change_note, updated_at FROM legal_policy_versions WHERE policy_key = $1 AND status = 'draft'", [key]);
  const published = await one(null, "SELECT version, content, rendered, published_at FROM legal_policy_versions WHERE policy_key = $1 AND status = 'published'", [key]);
  const ctx = await tokens.context();
  const editable = draft ? draft.content : published ? published.content : DEFAULTS[key];
  const preview = tokens.render(editable, ctx);
  return {
    key, versions,
    draft: draft ? { version: draft.version, content: draft.content, changeNote: draft.change_note, updatedAt: draft.updated_at } : null,
    published: published ? { version: published.version, content: published.content, rendered: published.rendered, publishedAt: published.published_at } : null,
    editable, preview: preview.content, missing: dedupeMissing(preview.missing), problems: structureProblems(editable),
    tokens: tokens.catalogue(),
  };
}

async function adminVersion(key, version) {
  assertKey(key);
  const v = await one(null, `SELECT v.version, v.status, v.content, v.rendered, v.change_note, v.created_at, v.published_at, ${userName} AS published_by_name,
                                    (SELECT count(*)::int FROM policy_acceptances a WHERE a.policy_version_id = v.id) AS acceptances
                               FROM legal_policy_versions v LEFT JOIN users u ON u.id = v.published_by
                              WHERE v.policy_key = $1 AND v.version = $2`, [key, version]);
  if (!v) throw E.notFound('POLICY_VERSION_NOT_FOUND');
  return v;
}

/** Saves the draft; if there is none (policy already published), a new draft version is opened. */
async function saveDraft(key, content, changeNote, actor, ip) {
  assertKey(key);
  const fatal = structureProblems(content).filter((p) => p.code === 'UNKNOWN_TOKENS');
  if (fatal.length) throw E.validation(fatal.map((p) => ({ in: 'body', path: 'content', code: p.code, message: `unknown tokens: ${p.tokens.join(', ')}` })));
  return withTransaction(async (c) => {
    await one(c, 'SELECT key FROM legal_policies WHERE key = $1 FOR UPDATE', [key]);
    let row = await one(c, "UPDATE legal_policy_versions SET content = $2, change_note = $3, updated_by = $4 WHERE policy_key = $1 AND status = 'draft' RETURNING id, version", [key, content, changeNote || null, actor.id]);
    if (!row) {
      row = await one(c, `INSERT INTO legal_policy_versions (policy_key, version, status, content, change_note, created_by, updated_by)
                          SELECT $1, COALESCE(MAX(version), 0) + 1, 'draft', $2, $3, $4, $4 FROM legal_policy_versions WHERE policy_key = $1
                          RETURNING id, version`, [key, content, changeNote || null, actor.id]);
    }
    await audit.log(c, { actorId: actor.id, action: 'legal.draft_save', entity: 'legal_policy', entityId: key, diff: { version: row.version }, ip });
    return { key, version: row.version, problems: structureProblems(content) };
  });
}

async function discardDraft(key, actor, ip) {
  assertKey(key);
  return withTransaction(async (c) => {
    const published = await one(c, "SELECT 1 FROM legal_policy_versions WHERE policy_key = $1 AND status = 'published'", [key]);
    if (!published) throw E.conflict('DRAFT_IS_ONLY_VERSION'); // nothing to fall back to
    const d = await one(c, "DELETE FROM legal_policy_versions WHERE policy_key = $1 AND status = 'draft' RETURNING version", [key]);
    if (!d) throw E.notFound('DRAFT_NOT_FOUND');
    await audit.log(c, { actorId: actor.id, action: 'legal.draft_discard', entity: 'legal_policy', entityId: key, diff: { version: d.version }, ip });
    return { ok: true };
  });
}

/** Publishes the draft: complete in all three languages and every {{token}} filled — otherwise 422 with the gaps. */
async function publish(key, changeNote, actor, ip) {
  assertKey(key);
  const result = await withTransaction(async (c) => {
    await one(c, 'SELECT key FROM legal_policies WHERE key = $1 FOR UPDATE', [key]);
    const draft = await one(c, "SELECT id, version, content FROM legal_policy_versions WHERE policy_key = $1 AND status = 'draft'", [key]);
    if (!draft) throw E.notFound('DRAFT_NOT_FOUND');
    const problems = structureProblems(draft.content);
    if (problems.length) throw E.validation(problems.map((p) => ({ in: 'body', path: 'content', code: p.code, message: JSON.stringify(p) })));
    const { content: rendered, missing } = tokens.render(draft.content, await tokens.context(c));
    if (missing.length) throw E.conflict('LEGAL_INFO_MISSING', { missing: dedupeMissing(missing) });
    await one(c, "UPDATE legal_policy_versions SET status = 'superseded' WHERE policy_key = $1 AND status = 'published' RETURNING id", [key]);
    const pub = await one(c, `UPDATE legal_policy_versions SET status = 'published', rendered = $2, published_at = now(), published_by = $3,
                                     change_note = COALESCE($4, change_note), updated_by = $3
                               WHERE id = $1 RETURNING version, published_at`, [draft.id, rendered, actor.id, changeNote || null]);
    await audit.log(c, { actorId: actor.id, action: 'legal.publish', entity: 'legal_policy', entityId: key, diff: { version: pub.version }, ip });
    return { key, version: pub.version, publishedAt: pub.published_at };
  });
  return result;
}

/* ------------------------------------------------------------------ public */

/**
 * Migration 0009 creates the legal tables. While it is still pending (the API logs "MIGRATIONS PENDING" at
 * start-up), the storefront must keep working: public reads return "nothing published" instead of failing the
 * whole bootstrap, and orders / bookings follow the same rule as "no Terms published" (refused in production).
 * Checked with to_regclass so an open transaction is never aborted. Only a positive answer is cached.
 */
let tablesReady = false;
async function legalTablesReady(client = null) {
  if (tablesReady) return true;
  const r = await one(client, "SELECT to_regclass('public.legal_policy_versions') IS NOT NULL AND to_regclass('public.payment_brands') IS NOT NULL AND to_regclass('public.business_profile') IS NOT NULL AS ok");
  if (r.ok) tablesReady = true;
  else logger.error('Legal tables missing — migration 0009 is pending: run `npm run migrate` in backend/');
  return r.ok;
}

const pickLocale = (l) => (LOCALES.includes(l) ? l : 'en');

async function publicList(locale) {
  if (!(await legalTablesReady())) return [];
  const l = pickLocale(locale);
  const rows = await many(null, `SELECT v.policy_key AS key, v.version, v.published_at, v.rendered->$1->>'title' AS title
                                   FROM legal_policy_versions v JOIN legal_policies p ON p.key = v.policy_key
                                  WHERE v.status = 'published' ORDER BY p.sort`, [l]);
  return rows.map((r) => ({ key: r.key, version: r.version, title: r.title, publishedAt: r.published_at }));
}

async function publicGet(key, locale, version = null) {
  assertKey(key);
  const l = pickLocale(locale);
  const v = version == null
    ? await one(null, "SELECT version, rendered, published_at, status FROM legal_policy_versions WHERE policy_key = $1 AND status = 'published'", [key])
    : await one(null, "SELECT version, rendered, published_at, status FROM legal_policy_versions WHERE policy_key = $1 AND version = $2 AND status <> 'draft'", [key, version]);
  if (!v) throw E.notFound('POLICY_NOT_PUBLISHED');
  const current = version == null ? v.version : (await one(null, "SELECT version FROM legal_policy_versions WHERE policy_key = $1 AND status = 'published'", [key]) || {}).version;
  const r = v.rendered[l];
  return { key, version: v.version, currentVersion: current || null, isCurrent: v.status === 'published', publishedAt: v.published_at, title: r.title, summary: r.summary, sections: r.sections };
}

/* -------------------------------------------------------------- acceptance */

/**
 * Checks the policies accepted at checkout / booking. `legal` = { accept: true, versions: { terms: 3, … } }.
 * Every currently published policy of the set must be accepted at its current version (409 POLICY_CHANGED otherwise:
 * the customer must see the new text). While no Terms are published the check is skipped outside production;
 * in production orders and bookings are refused (the bank requires accepted Terms before payment).
 */
async function verifyAcceptance(client, subjectType, legal) {
  const set = ACCEPTANCE_SETS[subjectType];
  if (!(await legalTablesReady(client))) {
    if (env.NODE_ENV === 'production') throw E.unavailable('TERMS_NOT_PUBLISHED');
    return [];
  }
  const current = await many(client, "SELECT id, policy_key, version FROM legal_policy_versions WHERE status = 'published' AND policy_key = ANY($1)", [set]);
  const terms = current.find((p) => p.policy_key === 'terms');
  if (!terms) {
    if (env.NODE_ENV === 'production') throw E.unavailable('TERMS_NOT_PUBLISHED');
    return [];
  }
  if (!legal || legal.accept !== true) throw E.validation([{ in: 'body', path: 'legal.accept', code: 'required', message: 'the Terms and Conditions must be accepted' }]);
  const versions = legal.versions || {};
  const stale = current.filter((p) => Number(versions[p.policy_key]) !== p.version);
  if (stale.length) throw E.conflict('POLICY_CHANGED', { policies: Object.fromEntries(current.map((p) => [p.policy_key, p.version])) });
  return current;
}

async function recordAcceptance(client, subjectType, subjectId, accepted, req, email) {
  for (const p of accepted) {
    await one(client, `INSERT INTO policy_acceptances (subject_type, subject_id, policy_key, policy_version_id, version, user_id, email, locale, ip, user_agent)
                       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`,
    [subjectType, subjectId, p.policy_key, p.id, p.version, req.user ? req.user.id : null, email || null, req.locale || 'en',
      req.ip || null, String(req.get('user-agent') || '').slice(0, 300) || null]);
  }
}

async function acceptancesFor(subjectType, subjectId) {
  return many(null, `SELECT policy_key AS key, version, accepted_at, locale, ip FROM policy_acceptances WHERE subject_type = $1 AND subject_id = $2 ORDER BY policy_key`, [subjectType, subjectId]);
}

/* ------------------------------------------------------- business profile */

const loc = (o, l) => (o && typeof o[l] === 'string' && o[l].trim() ? o[l].trim() : null);

async function profile() {
  const p = await one(null, 'SELECT * FROM business_profile WHERE id = 1');
  const lab = await one(null, "SELECT id, duration_min, max_participants, cancel_window_min, visit_price_amd FROM booking_services WHERE key = 'lab_visit'");
  return { ...p, lab };
}

async function updateProfile(patch, actor, ip) {
  return withTransaction(async (c) => {
    const before = await one(c, 'SELECT * FROM business_profile WHERE id = 1 FOR UPDATE');
    const cols = ['legal_name', 'tax_id', 'registration_number', 'legal_address', 'address', 'phone', 'email', 'working_hours', 'social_links', 'conditions'].filter((k) => k in patch);
    let row = before;
    if (cols.length) {
      const vals = cols.map((k) => (k === 'conditions' ? { ...(before.conditions || {}), ...patch.conditions } : patch[k]));
      row = await one(c, `UPDATE business_profile SET ${cols.map((k, i) => `${k} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1} WHERE id = 1 RETURNING *`, [...vals.map((v) => (v != null && typeof v === 'object' ? JSON.stringify(v) : v)), actor.id]);
    }
    if (patch.lab) {
      await one(c, `UPDATE booking_services SET cancel_window_min = $1, visit_price_amd = $2 WHERE key = 'lab_visit' RETURNING id`,
        [patch.lab.cancel_window_min ?? null, patch.lab.visit_price_amd ?? null]);
    }
    await audit.log(c, { actorId: actor.id, action: 'business_profile.update', entity: 'business_profile', entityId: 1, diff: { fields: [...cols, ...(patch.lab ? ['lab'] : [])] }, ip });
    return row;
  });
}

/** Public contact block (footer, contact page, checkout): only filled fields. */
async function publicProfile(locale) {
  if (!(await legalTablesReady())) return null;
  const l = pickLocale(locale);
  const [p, s] = await Promise.all([one(null, 'SELECT * FROM business_profile WHERE id = 1'), one(null, 'SELECT store_name FROM site_settings WHERE id = 1')]);
  if (!p) return null;
  return {
    storeName: s.store_name, legalName: loc(p.legal_name, l), taxId: p.tax_id || null, registrationNumber: p.registration_number || null,
    legalAddress: loc(p.legal_address, l), address: loc(p.address, l), phone: p.phone || null, email: p.email || null,
    hours: loc(p.working_hours, l), social: (p.social_links || []).filter((x) => x && x.url),
  };
}

/* ---------------------------------------------------------- payment logos */

async function brandsAdmin() {
  return many(null, `SELECT b.key, b.name, b.method, b.media_id, b.is_visible, b.sort, b.updated_at, m.url, m.mime
                       FROM payment_brands b LEFT JOIN media m ON m.id = b.media_id ORDER BY b.sort, b.key`);
}

const LOGO_MIME = ['image/png', 'image/webp', 'image/jpeg']; // media uploads are re-encoded raster images (no SVG: script risk)
async function updateBrand(key, patch, actor, ip) {
  return withTransaction(async (c) => {
    const b = await one(c, 'SELECT * FROM payment_brands WHERE key = $1 FOR UPDATE', [key]);
    if (!b) throw E.notFound('PAYMENT_BRAND_NOT_FOUND');
    const mediaId = 'media_id' in patch ? patch.media_id : b.media_id;
    if (mediaId != null) {
      const m = await one(c, 'SELECT mime FROM media WHERE id = $1', [mediaId]);
      if (!m) throw E.notFound('MEDIA_NOT_FOUND');
      if (!LOGO_MIME.includes(m.mime)) throw E.validation([{ in: 'body', path: 'media_id', code: 'mime', message: 'logo must be PNG, WebP or JPEG' }]);
    }
    const visible = 'is_visible' in patch ? patch.is_visible : b.is_visible;
    if (visible && mediaId == null) throw E.conflict('LOGO_REQUIRED');
    const row = await one(c, `UPDATE payment_brands SET media_id = $2, is_visible = $3, sort = COALESCE($4, sort), updated_by = $5 WHERE key = $1 RETURNING *`,
      [key, mediaId, visible && mediaId != null, patch.sort ?? null, actor.id]);
    await audit.log(c, { actorId: actor.id, action: 'payment_brand.update', entity: 'payment_brands', entityId: key, diff: patch, ip });
    return row;
  });
}

/** Logos shown on the storefront: visible, uploaded, and their payment method currently enabled and working. */
async function publicBrands(availableMethods) {
  if (!(await legalTablesReady())) return [];
  const rows = await many(null, `SELECT b.key, b.name, b.method, m.url FROM payment_brands b JOIN media m ON m.id = b.media_id
                                  WHERE b.is_visible ORDER BY b.sort, b.key`);
  return rows.filter((r) => availableMethods.includes(r.method)).map((r) => ({ key: r.key, name: r.name, method: r.method, url: r.url }));
}

/* -------------------------------------------------------------- readiness */

/** Merchant-approval checklist for Admin → Legal (and the compliance report). */
async function readiness() {
  const [list, p, brands, gw, lab, ph] = await Promise.all([
    adminList(), one(null, 'SELECT * FROM business_profile WHERE id = 1'), brandsAdmin(),
    one(null, "SELECT gateway, mode FROM payment_gateway_configs WHERE is_active"),
    one(null, "SELECT visit_price_amd FROM booking_services WHERE key = 'lab_visit'"),
    one(null, `SELECT (SELECT count(*)::int FROM products WHERE is_placeholder AND status = 'active') AS products,
                      (SELECT count(*)::int FROM collections WHERE is_placeholder AND is_active) AS collections,
                      (SELECT count(*)::int FROM cms_pages WHERE is_placeholder AND status = 'published') AS pages,
                      (SELECT count(*)::int FROM homepage_sections WHERE is_placeholder AND is_visible) AS sections`),
  ]);
  const ctx = await tokens.context();
  const all3 = (o) => LOCALES.every((l) => loc(o, l));
  const items = [
    ...list.map((x) => ({ key: `policy.${x.key}`, ok: !!x.published, detail: x.published ? `v${x.published.version}` : (x.draft && x.draft.missing.length ? `missing: ${x.draft.missing.map((m) => m.token).join(', ')}` : 'not published') })),
    { key: 'company.legalName', ok: all3(p.legal_name) }, { key: 'company.taxId', ok: !!p.tax_id }, { key: 'company.registrationNumber', ok: !!p.registration_number },
    { key: 'company.legalAddress', ok: all3(p.legal_address) }, { key: 'company.address', ok: all3(p.address) },
    { key: 'contact.phone', ok: !!p.phone }, { key: 'contact.email', ok: !!p.email }, { key: 'contact.hours', ok: all3(p.working_hours) },
    { key: 'lab.price', ok: lab ? lab.visit_price_amd != null : false },
    ...['card', 'idram'].map((m) => ({ key: `logos.${m}`, ok: !ctx.payments.includes(m) || brands.some((b) => b.method === m && b.is_visible), detail: ctx.payments.includes(m) ? 'method available' : 'method not available — no logo shown' })),
    { key: 'payments.cardGatewayLive', ok: !!(gw && gw.gateway !== 'mock' && gw.mode === 'production'), detail: gw ? `${gw.gateway} (${gw.mode})` : 'no active card gateway' },
    { key: 'content.noPlaceholders', ok: !ph.products && !ph.collections && !ph.pages && !ph.sections, detail: ph },
  ];
  return { ready: items.every((i) => i.ok), items, paymentMethods: ctx.payments };
}

module.exports = {
  KEYS, ACCEPTANCE_SETS, ensureDrafts, adminList, adminGet, adminVersion, saveDraft, discardDraft, publish,
  publicList, publicGet, verifyAcceptance, recordAcceptance, acceptancesFor,
  profile, updateProfile, publicProfile, brandsAdmin, updateBrand, publicBrands, readiness, structureProblems, legalTablesReady,
};
