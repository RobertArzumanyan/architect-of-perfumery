'use strict';
/** Test data builders. Values are test fixtures only (not business data). */
const crypto = require('crypto');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { db } = require('./harness');

const uuid = () => crypto.randomUUID();

async function product({ price = 30000, stock = 10, volume = 50, name = 'Test perfume' } = {}) {
  const slug = `p-${crypto.randomBytes(4).toString('hex')}`;
  const p = (await db().query("INSERT INTO products (slug, status) VALUES ($1,'active') RETURNING id", [slug])).rows[0];
  await db().query("INSERT INTO product_translations (product_id, locale, name) VALUES ($1,'en',$2),($1,'hy',$2)", [p.id, name]);
  const v = (await db().query('INSERT INTO product_variants (product_id, volume_ml, sku, price_amd) VALUES ($1,$2,$3,$4) RETURNING id', [p.id, volume, `SKU-${slug}`, price])).rows[0];
  await db().query('INSERT INTO inventory (variant_id, on_hand) VALUES ($1,$2)', [v.id, stock]);
  return { productId: p.id, variantId: v.id, slug, price };
}

async function promotion({ productIds, rule = 'cheapest_in_group', oos = 'no_gift', buy = 5, get = 1, stack = false } = {}) {
  const p = (await db().query(`INSERT INTO promotions (name, is_enabled, starts_at, ends_at, buy_qty, get_qty, gift_selection_rule, out_of_stock_behaviour, stack_with_promo_codes)
       VALUES ('B5G1', true, now() - interval '1 day', now() + interval '30 days', $1, $2, $3, $4, $5) RETURNING id`, [buy, get, rule, oos, stack])).rows[0];
  for (const id of productIds) await db().query('INSERT INTO promotion_eligible_products (promotion_id, product_id) VALUES ($1,$2)', [p.id, id]);
  return p.id;
}

async function userWithRole(roleKey, { password = 'correct-horse-battery', email } = {}) {
  email = email || `${roleKey || 'customer'}-${crypto.randomBytes(3).toString('hex')}@test.local`;
  const u = (await db().query('INSERT INTO users (email, password_hash, first_name, last_name) VALUES ($1,$2,$3,$4) RETURNING id', [email, await bcrypt.hash(password, 4), 'Test', 'User'])).rows[0];
  if (roleKey) await db().query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE key = $2', [u.id, roleKey]);
  return { id: u.id, email, password };
}

/** Logged-in mobile-style client (bearer token: no cookies/CSRF juggling in tests). */
async function client(app, user) {
  const res = await request(app).post('/api/v1/auth/login').set('X-Client', 'mobile').send({ email: user.email, password: user.password });
  if (res.status !== 200) throw new Error(`login failed ${res.status} ${JSON.stringify(res.body)}`);
  const token = res.body.token;
  const wrap = (m) => (url) => request(app)[m](url).set('Authorization', `Bearer ${token}`).set('X-Client', 'mobile');
  return { token, get: wrap('get'), post: wrap('post'), patch: wrap('patch'), put: wrap('put'), delete: wrap('delete') };
}

/** Guest client that keeps its cart token like the mobile app does: await g.call('post', url, body). */
function guest(app) {
  let cartToken = null;
  async function call(method, url, body, headers = {}) {
    const r = request(app)[method](url).set('X-Client', 'mobile');
    if (cartToken) r.set('X-Cart-Token', cartToken);
    for (const [k, v] of Object.entries(headers)) r.set(k, v);
    const res = await (body ? r.send(body) : r);
    if (res.headers['x-cart-token']) cartToken = res.headers['x-cart-token'];
    return res;
  }
  const get = (url) => ({ then: (ok, err) => call('get', url).then(ok, err) });
  const post = (url) => {
    const headers = {};
    const chain = { set: (k, v) => { headers[k] = v; return chain; }, send: (body) => call('post', url, body, headers), then: (ok, err) => call('post', url, undefined, headers).then(ok, err) };
    return chain;
  };
  return { call, get, post, token: () => cartToken };
}

async function placeOrder(c, { paymentMethod = 'cod', email = 'buyer@test.local', key = uuid() } = {}) {
  const q = await c.get('/api/v1/checkout/quote?deliveryMethodId=2');
  return c.post('/api/v1/checkout/orders').set('Idempotency-Key', key).send({
    pricingHash: q.body.pricingHash, paymentMethod, deliveryMethodId: 2, email, phone: '+37400000000',
  });
}

/** Mock bank test credentials (see src/integrations/payments/gateways/mock.gateway.js). */
const MOCK = { merchantId: 'MOCK-MERCHANT-001', apiKey: 'mock_sk_test_7f3a9c21', webhookSecret: 'mock_whsec_test_51d0e8' };

/** Configure + test + activate the mock card gateway through the Admin API and switch online payments on. */
async function mockGateway(app) {
  const admin = await client(app, await userWithRole('administrator'));
  const put = await admin.put('/api/v1/admin/payment-gateways/mock').send({ mode: 'test', publicConfig: { merchantId: MOCK.merchantId }, secrets: { apiKey: MOCK.apiKey, webhookSecret: MOCK.webhookSecret } });
  if (put.status !== 200) throw new Error(`gateway save ${put.status} ${JSON.stringify(put.body)}`);
  const t = await admin.post('/api/v1/admin/payment-gateways/mock/test');
  if (!t.body.ok) throw new Error(`gateway test ${JSON.stringify(t.body)}`);
  const a = await admin.post('/api/v1/admin/payment-gateways/mock/activate');
  if (a.status !== 200) throw new Error(`activate ${a.status} ${JSON.stringify(a.body)}`);
  await admin.patch('/api/v1/admin/settings/payments/card_gateway').send({ is_enabled: true });
  return admin;
}

/** The customer acts on the mock bank's hosted page; returns the storefront URL the browser finally lands on. */
async function mockBank(app, redirectUrl, action) {
  const bankPath = new URL(redirectUrl).pathname;
  const page = await request(app).get(bankPath);
  if (page.status !== 200) throw new Error(`bank page ${page.status}`);
  const done = await request(app).post(`${bankPath}/complete`).type('form').send({ action });
  if (done.status !== 303) throw new Error(`bank complete ${done.status}`);
  const back = await request(app).get(new URL(done.headers.location).pathname);
  return back.headers.location;
}

module.exports = { uuid, product, promotion, userWithRole, client, guest, placeOrder, MOCK, mockGateway, mockBank };
