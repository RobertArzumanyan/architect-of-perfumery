'use strict';
/**
 * Merchant (VPOS) compliance: versioned legal policies in hy/ru/en, publish only with real business details,
 * immutable published versions, mandatory recorded acceptance at checkout and booking, payment logos shown only for
 * working methods, admin permissions, Russian locale.
 */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

const PROFILE = {
  legal_name: { hy: '«Թեստ Արխիտեկտ» ՍՊԸ', ru: 'ООО «Тест Архитект»', en: 'Test Architect LLC' },
  tax_id: '01234567', registration_number: '264.110.1234567',
  legal_address: { hy: 'ՀՀ, ք. Երևան, Թեստային փ. 1', ru: 'РА, г. Ереван, ул. Тестовая, 1', en: '1 Test St, Yerevan, Armenia' },
  address: { hy: 'ք. Երևան, Թեստային փ. 1', ru: 'г. Ереван, ул. Тестовая, 1', en: '1 Test St, Yerevan' },
  phone: '+374 10 000000', email: 'shop@test.local',
  working_hours: { hy: 'Երկ–Շբթ 11:00–20:00', ru: 'Пн–Сб 11:00–20:00', en: 'Mon–Sat 11:00–20:00' },
  social_links: [{ network: 'instagram', url: 'https://instagram.com/test' }],
};
const T3 = (s) => ({ hy: `${s} (hy)`, ru: `${s} (ru)`, en: `${s} (en)` });
const CONDITIONS = {
  returns_period_days: 14, refund_processing_days: 5, complaints_response_days: 10,
  returns_conditions: T3('Returns conditions'), refund_cod_method: T3('COD refund'), order_cancellation: T3('Order cancellation'),
  delivery_area: T3('Delivery area'), delivery_timeframe: T3('Delivery times'), booking_payment: T3('Paid at the visit'), privacy_retention: T3('Retention'),
};

describe('legal policies, acceptance and merchant details', () => {
  let app; let admin; let editor; let p; let slotId;
  const db = (sql, args) => h.db().query(sql, args).then((r) => r.rows);
  before(async () => {
    app = await h.start();
    p = await f.product({ price: 20000, stock: 20 });
    admin = await f.client(app, await f.userWithRole('administrator'));
    editor = await f.client(app, await f.userWithRole('editor', { email: 'ed@test.local' }));
    slotId = (await db(`INSERT INTO booking_slots (service_id, starts_at, ends_at, capacity)
      SELECT id, now() + interval '5 days', now() + interval '5 days 90 minutes', 10 FROM booking_services WHERE key = 'lab_visit' RETURNING id`))[0].id;
  });
  after(h.stop);

  const order = async (legal, key = f.uuid()) => {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const q = await g.get('/api/v1/checkout/quote?deliveryMethodId=2');
    return g.call('post', '/api/v1/checkout/orders', { pricingHash: q.body.pricingHash, paymentMethod: 'cod', deliveryMethodId: 2, email: 'buyer@test.local', phone: '+37400000000', ...(legal ? { legal } : {}) }, { 'Idempotency-Key': key });
  };
  let n = 0;
  const book = (legal) => { n += 1; return request(app).post('/api/v1/booking/bookings').set('Idempotency-Key', f.uuid())
    .send({ slotId, participants: 1, firstName: 'Anna', lastName: 'Petrosyan', phone: `+374 91 00 01 ${String(n).padStart(2, '0')}`, email: `lb${n}@test.local`, ...(legal ? { legal } : {}) }); };

  it('policies are public (no sign-in); nothing is published initially and placeholder CMS policy pages are gone', async () => {
    const r = await request(app).get('/api/v1/public/legal');
    assert.equal(r.status, 200); assert.deepEqual(r.body.policies, []);
    const t = await request(app).get('/api/v1/public/legal/policies/terms');
    assert.equal(t.status, 404); assert.equal(t.body.error.code, 'POLICY_NOT_PUBLISHED');
    assert.equal((await request(app).get('/api/v1/public/legal/policies/unknown')).status, 422);
  });

  it('admin legal routes require legal.manage / legal.publish', async () => {
    assert.equal((await request(app).get('/api/v1/admin/legal/policies')).status, 401);
    assert.equal((await request(app).patch('/api/v1/admin/legal/business-profile').send({ phone: '+37411111111' })).status, 401);
    assert.equal((await request(app).post('/api/v1/admin/legal/policies/terms/publish').send({})).status, 401);
    assert.equal((await editor.get('/api/v1/admin/legal/policies')).status, 403);
    assert.equal((await editor.post('/api/v1/admin/legal/policies/terms/publish').send({})).status, 403);
    assert.equal((await editor.patch('/api/v1/admin/legal/payment-brands/visa').send({ is_visible: true })).status, 403);
  });

  it('first admin visit creates six drafts with the same structure in Armenian, Russian and English', async () => {
    const r = await admin.get('/api/v1/admin/legal/policies');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.items.map((i) => i.key), ['terms', 'privacy', 'personal-data', 'cancellation', 'returns', 'delivery']);
    for (const i of r.body.items) {
      assert.equal(i.published, null); assert.equal(i.draft.version, 1);
      assert.deepEqual(i.draft.problems, [], `${i.key}: ${JSON.stringify(i.draft.problems)}`);
      assert.ok(i.draft.missing.length > 0);
    }
    const [row] = await db("SELECT content FROM legal_policy_versions WHERE policy_key = 'returns'");
    for (const l of ['hy', 'ru', 'en']) assert.ok(row.content[l].title && row.content[l].sections.length === row.content.en.sections.length);
  });

  it('cannot publish while business details are missing — nothing is invented', async () => {
    const r = await admin.post('/api/v1/admin/legal/policies/terms/publish').send({});
    assert.equal(r.status, 409); assert.equal(r.body.error.code, 'LEGAL_INFO_MISSING');
    const tokens = r.body.error.details.missing.map((m) => m.token);
    for (const t of ['company.legalName', 'company.taxId', 'contact.phone', 'contact.email', 'complaints.responseDays', 'giftcard.validity']) assert.ok(tokens.includes(t), t);
    assert.equal((await request(app).get('/api/v1/public/legal/policies/terms')).status, 404);
  });

  it('while no Terms are published, production refuses orders and bookings (TERMS_NOT_PUBLISHED)', async () => {
    const env = require('../../src/config/env');
    const prev = env.NODE_ENV; env.NODE_ENV = 'production';
    try {
      const o = await order(null);
      assert.equal(o.status, 503); assert.equal(o.body.error.code, 'TERMS_NOT_PUBLISHED');
      const b = await book(null);
      assert.equal(b.status, 503); assert.equal(b.body.error.code, 'TERMS_NOT_PUBLISHED');
    } finally { env.NODE_ENV = prev; }
  });

  it('business details are validated; drafts with unknown tokens or uneven languages are rejected', async () => {
    assert.equal((await admin.patch('/api/v1/admin/legal/business-profile').send({ email: 'not-an-email' })).status, 422);
    assert.equal((await admin.patch('/api/v1/admin/legal/business-profile').send({ social_links: [{ network: 'instagram', url: 'http://insecure.example' }] })).status, 422);
    const cur = (await admin.get('/api/v1/admin/legal/policies/terms')).body.editable;
    const bad = JSON.parse(JSON.stringify(cur)); bad.ru.sections[0].body += ' {{company.bankAccount}}';
    const r = await admin.put('/api/v1/admin/legal/policies/terms/draft').send({ content: bad });
    assert.equal(r.status, 422);
    const uneven = JSON.parse(JSON.stringify(cur)); uneven.en.sections.pop();
    assert.equal((await admin.put('/api/v1/admin/legal/policies/terms/draft').send({ content: uneven })).status, 200); // saving a work in progress is fine…
    const pub = await admin.post('/api/v1/admin/legal/policies/terms/publish').send({});
    assert.equal(pub.status, 422); // …publishing it is not
    assert.ok(pub.body.error.details.some((d) => d.code === 'SECTION_COUNT_MISMATCH'));
    assert.equal((await admin.put('/api/v1/admin/legal/policies/terms/draft').send({ content: cur })).status, 200);
  });

  it('with real details entered, every policy publishes and renders in all three languages without placeholders', async () => {
    let r = await admin.patch('/api/v1/admin/legal/business-profile').send({ ...PROFILE, conditions: CONDITIONS, lab: { cancel_window_min: 1440, visit_price_amd: 15000 } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    await admin.patch('/api/v1/admin/settings/business-rules/giftcards.expiry_months').send({ value: 12, approved: true });
    for (const key of ['terms', 'privacy', 'personal-data', 'cancellation', 'returns', 'delivery']) {
      r = await admin.post(`/api/v1/admin/legal/policies/${key}/publish`).send({ changeNote: 'first publication' });
      assert.equal(r.status, 200, `${key}: ${JSON.stringify(r.body)}`); assert.equal(r.body.version, 1);
    }
    for (const [loc, name] of [['hy', PROFILE.legal_name.hy], ['ru', PROFILE.legal_name.ru], ['en', PROFILE.legal_name.en]]) {
      const t = await request(app).get('/api/v1/public/legal/policies/terms').set('X-Locale', loc);
      assert.equal(t.status, 200);
      const text = JSON.stringify(t.body);
      assert.ok(text.includes(name), loc); assert.ok(!text.includes('{{'), loc);
      assert.ok(text.includes('12'), 'gift card validity');
    }
    const d = await request(app).get('/api/v1/public/legal/policies/delivery').set('X-Locale', 'ru');
    const body = d.body.sections.map((s) => s.body).join('\n');
    assert.ok(body.includes('Стандартная доставка — бесплатно'), body); // real delivery methods and prices
    assert.ok(body.includes('15 000 ֏ (AMD)')); // laboratory price
    const c = await request(app).get('/api/v1/public/legal/policies/cancellation').set('X-Locale', 'ru');
    assert.ok(JSON.stringify(c.body).includes('за 24 часа до визита'));
    const list = await request(app).get('/api/v1/public/bootstrap').set('X-Locale', 'hy');
    assert.equal(list.body.legal.policies.length, 6);
    assert.equal(list.body.business.phone, PROFILE.phone); assert.equal(list.body.business.address, PROFILE.address.hy);
  });

  it('published versions are immutable in the database', async () => {
    await assert.rejects(h.db().query("UPDATE legal_policy_versions SET content = '{}' WHERE policy_key = 'terms' AND status = 'published'"), /immutable/);
    await assert.rejects(h.db().query("DELETE FROM legal_policy_versions WHERE policy_key = 'terms'"), /cannot be deleted/);
  });

  let accepted;
  it('checkout requires accepting the Terms at the current versions and records version + time', async () => {
    const boot = (await request(app).get('/api/v1/public/bootstrap')).body;
    const versions = Object.fromEntries(boot.legal.policies.map((x) => [x.key, x.version]));
    let r = await order(null);
    assert.equal(r.status, 422); assert.equal(r.body.error.details[0].path, 'legal.accept');
    r = await order({ accept: false, versions });
    assert.equal(r.status, 422);
    r = await order({ accept: true, versions: { ...versions, terms: 99 } });
    assert.equal(r.status, 409); assert.equal(r.body.error.code, 'POLICY_CHANGED');
    r = await order({ accept: true, versions });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const rows = await db(`SELECT a.* FROM policy_acceptances a JOIN orders o ON o.id = a.subject_id WHERE a.subject_type = 'order' AND o.order_number = $1 ORDER BY policy_key`, [r.body.order.number]);
    assert.deepEqual(rows.map((x) => x.policy_key), ['cancellation', 'delivery', 'personal-data', 'privacy', 'returns', 'terms']);
    assert.ok(rows.every((x) => x.version === 1 && x.accepted_at && x.email === 'buyer@test.local'));
    accepted = versions;
  });

  it('a booking request requires acceptance too (terms, cancellation, delivery, privacy, personal data)', async () => {
    let r = await book(null);
    assert.equal(r.status, 422);
    r = await book({ accept: true, versions: accepted });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const rows = await db("SELECT a.policy_key FROM policy_acceptances a JOIN bookings b ON b.id = a.subject_id WHERE a.subject_type = 'booking' AND b.ref = $1 ORDER BY 1", [r.body.ref]);
    assert.deepEqual(rows.map((x) => x.policy_key), ['cancellation', 'delivery', 'personal-data', 'privacy', 'terms']);
  });

  it('publishing a new version supersedes the old one; the accepted text stays readable; old acceptance is refused', async () => {
    const cur = (await admin.get('/api/v1/admin/legal/policies/terms')).body;
    assert.equal(cur.draft, null); assert.equal(cur.published.version, 1);
    const next = JSON.parse(JSON.stringify(cur.editable));
    next.en.sections[0].title = '1. The seller (updated)';
    assert.equal((await admin.put('/api/v1/admin/legal/policies/terms/draft').send({ content: next, changeNote: 'wording' })).body.version, 2);
    assert.equal((await admin.post('/api/v1/admin/legal/policies/terms/publish').send({})).body.version, 2);
    const old = await request(app).get('/api/v1/public/legal/policies/terms/versions/1');
    assert.equal(old.status, 200); assert.equal(old.body.isCurrent, false); assert.equal(old.body.currentVersion, 2);
    const hist = (await admin.get('/api/v1/admin/legal/policies/terms')).body.versions;
    assert.deepEqual(hist.map((v) => [v.version, v.status]), [[2, 'published'], [1, 'superseded']]);
    const v1 = await admin.get('/api/v1/admin/legal/policies/terms/versions/1');
    assert.ok(v1.body.acceptances >= 2);
    const r = await order({ accept: true, versions: accepted });
    assert.equal(r.status, 409); assert.equal(r.body.error.code, 'POLICY_CHANGED');
    assert.equal(r.body.error.details.policies.terms, 2);
    const audit = await db("SELECT count(*)::int AS n FROM audit_log WHERE action = 'legal.publish'");
    assert.equal(audit[0].n, 7);
  });

  it('payment logos: hidden until an official image is set, and never shown for a method that does not work', async () => {
    let r = await admin.patch('/api/v1/admin/legal/payment-brands/visa').send({ is_visible: true });
    assert.equal(r.status, 409); assert.equal(r.body.error.code, 'LOGO_REQUIRED');
    const [m] = await db("INSERT INTO media (url, mime, source) VALUES ('/uploads/visa-test.png', 'image/png', 'upload') RETURNING id");
    r = await admin.patch('/api/v1/admin/legal/payment-brands/visa').send({ media_id: m.id, is_visible: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    let boot = (await request(app).get('/api/v1/public/bootstrap')).body;
    assert.equal(boot.paymentMethods.find((x) => x.method === 'card').available, false);
    assert.deepEqual(boot.paymentBrands, []); // card payments do not work here → no card logo
    await f.mockGateway(app); // a working (test) card gateway
    boot = (await request(app).get('/api/v1/public/bootstrap')).body;
    assert.deepEqual(boot.paymentBrands.map((b) => b.key), ['visa']);
    const [svg] = await db("INSERT INTO media (url, mime, source) VALUES ('/uploads/x.svg', 'image/svg+xml', 'upload') RETURNING id");
    assert.equal((await admin.patch('/api/v1/admin/legal/payment-brands/arca').send({ media_id: svg.id })).status, 422);
  });

  it('readiness checklist reports what still blocks merchant approval', async () => {
    const r = await admin.get('/api/v1/admin/legal/readiness');
    assert.equal(r.status, 200);
    const item = (k) => r.body.items.find((i) => i.key === k);
    assert.equal(item('policy.terms').ok, true); assert.equal(item('contact.phone').ok, true);
    assert.equal(item('payments.cardGatewayLive').ok, false); // mock gateway in test mode is not a live bank integration
    assert.equal(r.body.ready, false);
  });

  it('a product without a set price (0 ֏) cannot be ordered', async () => {
    const z = await f.product({ price: 20000, stock: 5, name: 'Unpriced' });
    await db('UPDATE product_variants SET price_amd = 0 WHERE id = $1', [z.variantId]);
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: z.variantId, quantity: 1 });
    const q = await g.get('/api/v1/checkout/quote?deliveryMethodId=2');
    assert.ok(q.body.issues.some((i) => i.code === 'PRICE_NOT_SET'));
    const versions = (await request(app).get('/api/v1/public/bootstrap')).body.legal.policies.reduce((o, x) => ({ ...o, [x.key]: x.version }), {});
    const r = await g.call('post', '/api/v1/checkout/orders', { pricingHash: q.body.pricingHash, paymentMethod: 'cod', deliveryMethodId: 2, email: 'z@test.local', phone: '+37400000000', legal: { accept: true, versions } }, { 'Idempotency-Key': f.uuid() });
    assert.equal(r.status, 409); assert.equal(r.body.error.code, 'PRICE_NOT_SET');
  });

  it('Russian locale: API messages, e-mails and reference data in Russian', async () => {
    const r = await request(app).get('/api/v1/public/legal/policies/nope/versions/1').set('X-Locale', 'ru');
    assert.equal(r.status, 422);
    const nf = await request(app).get('/api/v1/booking/bookings/B999999?email=x@test.local').set('X-Locale', 'ru');
    assert.equal(nf.status, 404); assert.equal(nf.body.error.message, 'Бронирование не найдено.');
    const b = await request(app).post('/api/v1/booking/bookings').set('Idempotency-Key', f.uuid()).set('X-Locale', 'ru')
      .send({ slotId, participants: 1, firstName: 'Анна', lastName: 'Петросян', phone: '+374 91 22 33 44', email: 'ru@test.local', legal: { accept: true, versions: (await request(app).get('/api/v1/public/bootstrap')).body.legal.policies.reduce((o, x) => ({ ...o, [x.key]: x.version }), {}) } });
    assert.equal(b.status, 201, JSON.stringify(b.body));
    const [mail] = await db("SELECT locale, template_key FROM email_outbox WHERE to_email = 'ru@test.local'");
    assert.equal(mail.locale, 'ru');
    const tpl = require('../../src/integrations/email/templates');
    const m = await tpl.render('booking_received', 'ru', { ref: b.body.ref, date: '01.01.2027', time: '12:00', participants: 1 });
    assert.match(m.subject, /Мы получили вашу заявку/);
    // laboratory cancels → the visitor is told by e-mail (Cancellation Policy §6)
    const [bk] = await db('SELECT id FROM bookings WHERE ref = $1', [b.body.ref]);
    assert.equal((await admin.patch(`/api/v1/admin/bookings/${bk.id}`).send({ status: 'cancelled' })).status, 200);
    const [cm] = await db("SELECT locale FROM email_outbox WHERE dedupe_key = $1", [`booking_cancelled:${bk.id}`]);
    assert.equal(cm.locale, 'ru');
  });
});
