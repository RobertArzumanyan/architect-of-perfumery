'use strict';
/**
 * Idram: credentials entered in the Admin Panel (encrypted), checkout hand-off, pre-check and checksum-verified result.
 * The checksum is computed here exactly as the adapter documents it (which must still be confirmed with Idram).
 */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

const RECEIVER = '110000601';
const SECRET = 'idram-test-secret-Zx81';

describe('Idram payments with Admin-configured credentials', () => {
  let app; let p; let admin;
  before(async () => {
    app = await h.start();
    p = await f.product({ price: 15000, stock: 10 });
    admin = await f.client(app, await f.userWithRole('administrator'));
  });
  after(h.stop);

  const db = (sql, args) => h.db().query(sql, args).then((r) => r.rows);
  const checksum = (b, secret = SECRET) => crypto.createHash('md5').update([b.EDP_REC_ACCOUNT, b.EDP_AMOUNT, secret, b.EDP_BILL_NO, b.EDP_PAYER_ACCOUNT, b.EDP_TRANS_ID, b.EDP_TRANS_DATE].join(':')).digest('hex').toUpperCase();
  const post = (body) => request(app).post('/api/v1/payments/idram/result').type('form').send(body);

  it('not offered until credentials exist; credentials saved in the Admin Panel are encrypted and never returned', async () => {
    await admin.patch('/api/v1/admin/settings/payments/idram').send({ is_enabled: true });
    let boot = await request(app).get('/api/v1/public/bootstrap');
    assert.equal(boot.body.paymentMethods.find((m) => m.method === 'idram').available, false);
    const r = await admin.put('/api/v1/admin/payment-gateways/idram').send({ mode: 'production', publicConfig: { receiverId: RECEIVER }, secrets: { secretKey: SECRET } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.status, 'ready'); assert.equal(r.body.source, 'admin');
    const [row] = await db("SELECT * FROM payment_gateway_configs WHERE gateway = 'idram'");
    assert.ok(!row.secrets_ciphertext.includes(SECRET)); assert.equal(row.is_active, false);
    const ov = await admin.get('/api/v1/admin/payment-gateways');
    assert.ok(!JSON.stringify(ov.body).includes(SECRET));
    assert.equal(ov.body.wallets.find((w) => w.key === 'idram').status, 'ready');
    boot = await request(app).get('/api/v1/public/bootstrap');
    assert.equal(boot.body.paymentMethods.find((m) => m.method === 'idram').available, true);
    // Idram is not a card gateway: it cannot be "activated" for card payments
    assert.equal((await admin.post('/api/v1/admin/payment-gateways/idram/activate')).status, 404);
  });

  let order; let pay;
  it('checkout hands off to Idram with the admin-configured receiver and the server-side amount', async () => {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const res = await f.placeOrder(g, { paymentMethod: 'idram' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.paymentAction.type, 'form_post');
    order = res.body.order;
    [pay] = await db('SELECT p.* FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.order_number = $1', [order.number]);
    assert.equal(res.body.paymentAction.fields.EDP_REC_ACCOUNT, RECEIVER);
    assert.equal(res.body.paymentAction.fields.EDP_AMOUNT, String(order.total));
    assert.equal(res.body.paymentAction.fields.EDP_BILL_NO, String(pay.id));
  });

  it('pre-check answers OK only for the right receiver and amount', async () => {
    assert.equal((await post({ EDP_PRECHECK: 'YES', EDP_BILL_NO: String(pay.id), EDP_REC_ACCOUNT: RECEIVER, EDP_AMOUNT: String(pay.amount_amd) })).text, 'OK');
    assert.equal((await post({ EDP_PRECHECK: 'YES', EDP_BILL_NO: String(pay.id), EDP_REC_ACCOUNT: RECEIVER, EDP_AMOUNT: '1' })).text, 'FAIL');
    assert.equal((await post({ EDP_PRECHECK: 'YES', EDP_BILL_NO: String(pay.id), EDP_REC_ACCOUNT: '999', EDP_AMOUNT: String(pay.amount_amd) })).text, 'FAIL');
  });

  it('result with a wrong checksum is rejected; the correct one marks the order paid exactly once', async () => {
    const base = { EDP_BILL_NO: String(pay.id), EDP_REC_ACCOUNT: RECEIVER, EDP_PAYER_ACCOUNT: '220000123', EDP_AMOUNT: String(pay.amount_amd), EDP_TRANS_ID: '009988776655', EDP_TRANS_DATE: '20/11/2026' };
    const bad = await post({ ...base, EDP_CHECKSUM: checksum(base, 'wrong-secret') });
    assert.equal(bad.status, 400);
    assert.equal((await db('SELECT payment_status FROM orders WHERE order_number = $1', [order.number]))[0].payment_status, 'pending');
    const good = { ...base, EDP_CHECKSUM: checksum(base) };
    const rs = await Promise.all([1, 2, 3].map(() => post(good)));
    assert.ok(rs.every((r) => r.status === 200 && r.text === 'OK'));
    assert.deepEqual((await db('SELECT status, payment_status FROM orders WHERE order_number = $1', [order.number]))[0], { status: 'received', payment_status: 'paid' });
    assert.equal((await db("SELECT COUNT(*)::int AS n FROM payment_status_history WHERE payment_id = $1 AND to_status = 'paid'", [pay.id]))[0].n, 1);
  });

  it('clearing the Admin credentials disables Idram again (no environment fallback set)', async () => {
    const r = await admin.put('/api/v1/admin/payment-gateways/idram').send({ mode: 'production', publicConfig: { receiverId: RECEIVER }, secrets: { secretKey: null } });
    assert.equal(r.body.status, 'incomplete');
    const boot = await request(app).get('/api/v1/public/bootstrap');
    assert.equal(boot.body.paymentMethods.find((m) => m.method === 'idram').available, false);
    assert.equal((await post({ EDP_PRECHECK: 'YES', EDP_BILL_NO: '1', EDP_REC_ACCOUNT: RECEIVER, EDP_AMOUNT: '1' })).status, 503);
  });
});
