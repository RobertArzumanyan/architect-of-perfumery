'use strict';
/**
 * Card payments through the gateway lifecycle (mock bank: hosted page + signed notifications + status API).
 * No real financial transaction is ever made: the mock gateway is a local simulation and refuses to run in production.
 */
const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('card payments — verified gateway lifecycle', () => {
  let app; let p; let admin; let mock; let lifecycle; let customer;
  before(async () => {
    app = await h.start();
    p = await f.product({ price: 20000, stock: 50 });
    admin = await f.mockGateway(app);
    mock = require('../../src/integrations/payments/gateways').mock;
    lifecycle = require('../../src/modules/payments/lifecycle.service');
    customer = await f.client(app, await f.userWithRole(null));
  });
  after(h.stop);
  afterEach(() => { Object.assign(mock.testHooks, { initTimeout: false, initReject: false, statusTimeout: false, delayMs: 0 }); });

  const db = (sql, args) => h.db().query(sql, args).then((r) => r.rows);
  async function cardOrder({ key } = {}) {
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const res = await f.placeOrder(g, { paymentMethod: 'card', key });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const [pay] = await db('SELECT p.* FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.order_number = $1 ORDER BY p.id DESC', [res.body.order.number]);
    return { res, order: res.body.order, action: res.body.paymentAction, pay, g };
  }
  const orderRow = async (number) => (await db('SELECT status, payment_status FROM orders WHERE order_number = $1', [number]))[0];
  const payRow = async (id) => (await db('SELECT * FROM payments WHERE id = $1', [id]))[0];
  const bankTx = async (ref) => (await db('SELECT * FROM payment_mock_gateway_transactions WHERE merchant_order_id = $1', [ref]))[0];
  const inv = async () => (await db('SELECT on_hand, reserved FROM inventory WHERE variant_id = $1', [p.variantId]))[0];
  const notification = (tx, event, extra = {}) => {
    const n = { bank_payment_id: tx.bank_payment_id, merchant_order_id: tx.merchant_order_id, event, ts: Math.floor(Date.now() / 1000), nonce: Math.random().toString(36).slice(2), ...extra };
    return { ...n, signature: mock.signNotification(f.MOCK.webhookSecret, n) };
  };

  it('successful payment: redirect to the hosted bank page → verified with the bank → order paid, stock committed', async () => {
    const before = await inv();
    const { order, action, pay } = await cardOrder();
    assert.equal(order.status, 'pending_payment');
    assert.equal(action.type, 'redirect');
    assert.match(action.url, /\/api\/v1\/payments\/mock-bank\/MOCK-/);
    assert.equal(pay.status, 'pending'); assert.equal(pay.gateway, 'mock'); assert.equal(pay.gateway_mode, 'test');
    assert.equal(pay.amount_amd, order.total); // amount from the server-side quote, never from the browser
    const landing = await f.mockBank(app, action.url, 'pay');
    assert.match(landing, new RegExp(`/checkout/success/${order.number.replace('#', '')}$`));
    assert.deepEqual(await orderRow(order.number), { status: 'received', payment_status: 'paid' });
    const after = await payRow(pay.id);
    assert.equal(after.status, 'paid'); assert.equal(after.verified_status, 'paid'); assert.equal(after.card_last4, '4242');
    assert.deepEqual(await inv(), { on_hand: before.on_hand - 1, reserved: before.reserved });
    const hist = await db('SELECT from_status, to_status, source FROM payment_status_history WHERE payment_id = $1 ORDER BY id', [pay.id]);
    assert.deepEqual(hist.map((x) => x.to_status), ['created', 'pending', 'paid']);
    assert.ok(['callback', 'return'].includes(hist[2].source));
  });

  it('failed (declined) payment: order stays pending with its stock hold for a retry; failure page', async () => {
    const { order, action, pay } = await cardOrder();
    const landing = await f.mockBank(app, action.url, 'decline');
    assert.match(landing, /\/checkout\/failed\//);
    assert.equal((await payRow(pay.id)).status, 'failed');
    assert.deepEqual(await orderRow(order.number), { status: 'pending_payment', payment_status: 'failed' });
  });

  it('cancelled payment: cancelled page, then "Try again" creates exactly one new bank attempt that can succeed', async () => {
    const { order, action, pay, g } = await cardOrder();
    const landing = await f.mockBank(app, action.url, 'cancel');
    assert.match(landing, /\/checkout\/cancelled\//);
    assert.equal((await payRow(pay.id)).status, 'cancelled');
    const [r1, r2] = await Promise.all([1, 2].map(() => g.call('post', `/api/v1/checkout/orders/${encodeURIComponent(order.number)}/retry-payment`, {})));
    const ok = [r1, r2].filter((r) => r.status === 200);
    assert.ok(ok.length >= 1);
    const attempts = await db("SELECT * FROM payments WHERE order_id = (SELECT id FROM orders WHERE order_number = $1) AND status <> 'cancelled'", [order.number]);
    assert.equal(attempts.length, 1, 'concurrent retries created more than one attempt');
    await f.mockBank(app, ok[0].body.paymentAction.url, 'pay');
    assert.deepEqual(await orderRow(order.number), { status: 'received', payment_status: 'paid' });
  });

  it('a browser hitting the return URL without paying never marks the order paid', async () => {
    const { order, pay } = await cardOrder();
    const r = await request(app).get(`/api/v1/payments/return/${pay.payment_ref}`);
    assert.equal(r.status, 303); assert.match(r.headers.location, /\/checkout\/pending\//);
    assert.deepEqual(await orderRow(order.number), { status: 'pending_payment', payment_status: 'pending' });
    assert.equal((await request(app).get('/api/v1/payments/return/not-a-uuid')).status, 404);
  });

  it('duplicate notification (10× concurrently, plus replays): verified and applied exactly once', async () => {
    const { order, pay } = await cardOrder();
    await h.db().query("UPDATE payment_mock_gateway_transactions SET status = 'paid' WHERE merchant_order_id = $1", [pay.payment_ref]); // customer paid at the bank
    const tx = await bankTx(pay.payment_ref);
    const body = notification(tx, 'paid');
    const results = await Promise.all(Array.from({ length: 10 }, () => request(app).post('/api/v1/payments/card/callback/mock').send(body)));
    assert.ok(results.every((r) => r.status === 200), results.map((r) => r.status).join(','));
    assert.equal(results.filter((r) => r.body.result === 'verified').length, 1);
    assert.equal(results.filter((r) => r.body.result === 'duplicate').length, 9);
    const hist = await db("SELECT COUNT(*)::int AS n FROM order_status_history s JOIN orders o ON o.id = s.order_id WHERE o.order_number = $1 AND s.to_status = 'received'", [order.number]);
    assert.equal(hist[0].n, 1);
    const emails = await db("SELECT COUNT(*)::int AS n FROM email_outbox WHERE dedupe_key = $1", [`order_confirmation:${(await db('SELECT id FROM orders WHERE order_number = $1', [order.number]))[0].id}`]);
    assert.equal(emails[0].n, 1);
    const paidRows = await db("SELECT COUNT(*)::int AS n FROM payment_status_history WHERE payment_id = $1 AND to_status = 'paid'", [pay.id]);
    assert.equal(paidRows[0].n, 1);
  });

  it('invalid notification signature is rejected and stored as rejected; nothing changes; the genuine one still applies', async () => {
    const { order, pay } = await cardOrder();
    const tx = await bankTx(pay.payment_ref);
    const forged = { ...notification(tx, 'paid'), signature: 'f'.repeat(64) };
    const r = await request(app).post('/api/v1/payments/card/callback/mock').send(forged);
    assert.equal(r.status, 400); assert.equal(r.body.result, 'invalid_signature');
    assert.equal((await payRow(pay.id)).status, 'pending');
    assert.deepEqual(await orderRow(order.number), { status: 'pending_payment', payment_status: 'pending' });
    const ev = await db("SELECT signature_valid, processing_result FROM payment_events WHERE payment_id = $1 AND event_type LIKE 'callback:%'", [pay.id]);
    assert.deepEqual(ev, [{ signature_valid: false, processing_result: 'rejected' }]);
    // stale (replayed) but correctly signed notification is also refused
    const stale = notification(tx, 'paid', { ts: Math.floor(Date.now() / 1000) - 3600 });
    assert.equal((await request(app).post('/api/v1/payments/card/callback/mock').send(stale)).status, 400);
    // a forged notification must not "use up" the event id of the genuine one that follows
    await h.db().query("UPDATE payment_mock_gateway_transactions SET status = 'paid' WHERE merchant_order_id = $1", [pay.payment_ref]);
    const genuine = { ...forged, signature: mock.signNotification(f.MOCK.webhookSecret, forged) };
    const ok = await request(app).post('/api/v1/payments/card/callback/mock').send(genuine);
    assert.equal(ok.status, 200); assert.equal(ok.body.result, 'verified');
    assert.equal((await orderRow(order.number)).payment_status, 'paid');
  });

  it('a validly signed "paid" notification is NOT trusted: the bank still says pending → order not paid', async () => {
    const { order, pay } = await cardOrder();
    const tx = await bankTx(pay.payment_ref); // still 'created' at the bank
    const r = await request(app).post('/api/v1/payments/card/callback/mock').send(notification(tx, 'paid'));
    assert.equal(r.status, 200);
    assert.equal((await payRow(pay.id)).status, 'pending');
    assert.equal((await orderRow(order.number)).payment_status, 'pending');
  });

  it('incorrect amount reported by the bank: never paid, order goes to manual review, admin alerted', async () => {
    const { order, pay } = await cardOrder();
    await h.db().query("UPDATE payment_mock_gateway_transactions SET status = 'paid', simulate = 'amount_mismatch' WHERE merchant_order_id = $1", [pay.payment_ref]);
    const v = await lifecycle.verifyPayment(pay.id);
    assert.equal(v.mismatch, true);
    assert.notEqual((await payRow(pay.id)).status, 'paid');
    assert.equal((await orderRow(order.number)).status, 'needs_attention');
    assert.match((await payRow(pay.id)).last_verify_error, /AMOUNT_MISMATCH/);
    assert.equal((await db("SELECT COUNT(*)::int AS n FROM admin_notifications WHERE type = 'payment_amount_mismatch' AND payload->>'paymentId' = $1", [String(pay.id)]))[0].n, 1);
  });

  it('expired transaction: attempt expires, order hold released; a late bank payment is still detected and handled', async () => {
    const before = await inv();
    const { order, pay } = await cardOrder();
    await h.db().query("UPDATE payments SET expires_at = now() - interval '1 minute', next_verify_at = now() - interval '1 second' WHERE id = $1", [pay.id]);
    await lifecycle.reconcile();
    assert.equal((await payRow(pay.id)).status, 'expired');
    await h.db().query("UPDATE orders SET reservation_expires_at = now() - interval '1 minute' WHERE order_number = $1", [order.number]);
    await require('../../src/modules/payments/payments.service').expireHolds();
    assert.equal((await orderRow(order.number)).status, 'cancelled');
    assert.deepEqual(await inv(), before);
    // the customer still completes the old bank page later → verification finds it, never lost
    await h.db().query("UPDATE payment_mock_gateway_transactions SET status = 'paid' WHERE merchant_order_id = $1", [pay.payment_ref]);
    await h.db().query("UPDATE payments SET next_verify_at = now() - interval '1 second' WHERE id = $1", [pay.id]);
    await lifecycle.reconcile();
    assert.equal((await payRow(pay.id)).status, 'paid');
    assert.equal((await orderRow(order.number)).payment_status, 'paid');
  });

  it('provider timeout at initialisation: status processing (unknown), no double attempt, resolved by verification', async () => {
    mock.testHooks.initTimeout = true; // bank creates the transaction but the answer never reaches us
    const { res, order, pay } = await cardOrder();
    assert.equal(res.body.paymentAction.type, 'pending');
    assert.equal(pay.status, 'processing');
    // "Try again" while the outcome is unknown is refused (it could double charge)
    mock.testHooks.initTimeout = false;
    await h.db().query("UPDATE payment_mock_gateway_transactions SET status = 'paid' WHERE merchant_order_id = $1", [pay.payment_ref]);
    mock.testHooks.statusTimeout = true;
    const g = f.guest(app);
    const blocked = await g.call('post', `/api/v1/checkout/orders/${encodeURIComponent(order.number)}/retry-payment`, {});
    assert.equal(blocked.status, 409); assert.equal(blocked.body.error.code, 'PAYMENT_IN_PROGRESS');
    // verification timeout keeps it uncertain — never failed, never paid
    const v1 = await lifecycle.verifyPayment(pay.id);
    assert.equal(v1.uncertain, true); assert.equal((await payRow(pay.id)).status, 'processing');
    mock.testHooks.statusTimeout = false;
    await h.db().query("UPDATE payments SET next_verify_at = now() - interval '1 second' WHERE id = $1", [pay.id]);
    await lifecycle.reconcile();
    assert.equal((await payRow(pay.id)).status, 'paid');
    assert.equal((await orderRow(order.number)).payment_status, 'paid');
    assert.equal((await db('SELECT COUNT(*)::int AS n FROM payment_mock_gateway_transactions WHERE merchant_order_id = $1', [pay.payment_ref]))[0].n, 1);
  });

  it('gateway refuses initialisation: attempt failed, customer gets a failure action (not an error page)', async () => {
    mock.testHooks.initReject = true;
    const { res, pay } = await cardOrder();
    assert.equal(res.body.paymentAction.type, 'failed');
    assert.equal(pay.status, 'failed'); assert.equal(pay.failure_code, 'MERCHANT_BLOCKED');
  });

  it('repeated checkout request (same Idempotency-Key, sequential and concurrent) → one order, one bank transaction, same redirect', async () => {
    const key = f.uuid();
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const q = await g.call('get', '/api/v1/checkout/quote?deliveryMethodId=2');
    const body = { pricingHash: q.body.pricingHash, paymentMethod: 'card', deliveryMethodId: 2, email: 'buyer@test.local', phone: '+37400000000' };
    const send = () => g.call('post', '/api/v1/checkout/orders', body, { 'Idempotency-Key': key });
    const first = await send();
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const again = await Promise.all([1, 2, 3].map(() => send()));
    for (const r of again) {
      assert.ok([200, 201].includes(r.status), `${r.status} ${JSON.stringify(r.body)}`);
      assert.equal(r.body.order.number, first.body.order.number);
      assert.deepEqual(r.body.paymentAction, first.body.paymentAction);
    }
    const rows = await db('SELECT p.payment_ref FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.order_number = $1', [first.body.order.number]);
    assert.equal(rows.length, 1);
    assert.equal((await db('SELECT COUNT(*)::int AS n FROM payment_mock_gateway_transactions WHERE merchant_order_id = $1', [rows[0].payment_ref]))[0].n, 1);
  });

  it('payment verification failure (bank status API error): stays unpaid, error recorded; admin retry verification later succeeds', async () => {
    const { order, pay } = await cardOrder();
    await h.db().query("UPDATE payment_mock_gateway_transactions SET status = 'paid', simulate = 'status_error' WHERE merchant_order_id = $1", [pay.payment_ref]);
    const ret = await request(app).get(`/api/v1/payments/return/${pay.payment_ref}`);
    assert.match(ret.headers.location, /\/checkout\/pending\//);
    const row = await payRow(pay.id);
    assert.equal(row.status, 'pending'); assert.match(row.last_verify_error, /status API returned an error/);
    assert.equal((await orderRow(order.number)).payment_status, 'pending');
    await h.db().query('UPDATE payment_mock_gateway_transactions SET simulate = NULL WHERE merchant_order_id = $1', [pay.payment_ref]);
    const v = await admin.post(`/api/v1/admin/payments/${pay.id}/verify`);
    assert.equal(v.status, 200); assert.equal(v.body.status, 'paid');
    assert.equal((await orderRow(order.number)).payment_status, 'paid');
    assert.ok((await db("SELECT COUNT(*)::int AS n FROM audit_log WHERE action = 'payments.verify' AND entity_id = $1", [String(pay.id)]))[0].n >= 1);
  });

  it('refund: recorded only after the bank confirms; partial then full; no double refund', async () => {
    const { order, action, pay } = await cardOrder();
    await f.mockBank(app, action.url, 'pay');
    const r1 = await admin.post(`/api/v1/admin/payments/${pay.id}/refund`).send({ amount: 5000, reason: 'test partial' });
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    assert.equal(r1.body.refund.status, 'succeeded');
    assert.equal((await payRow(pay.id)).status, 'partially_refunded');
    const tooMuch = await admin.post(`/api/v1/admin/payments/${pay.id}/refund`).send({ amount: pay.amount_amd });
    assert.equal(tooMuch.status, 400);
    const r2 = await admin.post(`/api/v1/admin/payments/${pay.id}/refund`).send({});
    assert.equal(r2.status, 200);
    const final = await payRow(pay.id);
    assert.equal(final.status, 'refunded'); assert.equal(final.refunded_amd, pay.amount_amd);
    assert.equal((await orderRow(order.number)).payment_status, 'refunded');
  });

  it('unauthorized admin access: anonymous 401, customer 403 on settings, transactions, verify, refund', async () => {
    const calls = [['get', '/api/v1/admin/payment-gateways'], ['put', '/api/v1/admin/payment-gateways/mock'], ['post', '/api/v1/admin/payment-gateways/mock/activate'],
      ['get', '/api/v1/admin/settings/payments'], ['patch', '/api/v1/admin/settings/payments/card_gateway'], ['post', '/api/v1/admin/payment-gateways/mock/test'],
      ['get', '/api/v1/admin/payments'], ['get', '/api/v1/admin/payments/1'], ['post', '/api/v1/admin/payments/1/verify'], ['post', '/api/v1/admin/payments/1/refund']];
    for (const [m, url] of calls) {
      const withBody = (r) => (m === 'get' ? r : r.send({ mode: 'test' }));
      assert.equal((await withBody(request(app)[m](url))).status, 401, `anon ${m} ${url}`);
      assert.equal((await withBody(customer[m](url))).status, 403, `customer ${m} ${url}`);
    }
    // there is no way to mark an online payment paid by hand
    const routes = await admin.get('/api/v1/admin/payments?page_size=1');
    assert.equal(routes.status, 200);
    assert.equal((await admin.post('/api/v1/admin/payments/1/mark-paid')).status, 404);
  });

  it('credential encryption: AES-GCM at rest, never returned by the API, unreadable with another key, never logged', async () => {
    const [row] = await db("SELECT * FROM payment_gateway_configs WHERE gateway = 'mock'");
    assert.match(row.secrets_ciphertext, /^v1:[0-9a-f]{8}:/);
    for (const secret of [f.MOCK.apiKey, f.MOCK.webhookSecret]) {
      assert.ok(!row.secrets_ciphertext.includes(secret));
      assert.ok(!JSON.stringify(row.public_config).includes(secret));
    }
    assert.deepEqual(row.secret_fields, ['apiKey', 'webhookSecret']);
    const ov = await admin.get('/api/v1/admin/payment-gateways');
    const text = JSON.stringify(ov.body);
    assert.ok(!text.includes(f.MOCK.apiKey) && !text.includes(f.MOCK.webhookSecret) && !text.includes(row.secrets_ciphertext));
    const mockView = ov.body.gateways.find((x) => x.key === 'mock');
    assert.deepEqual(mockView.config.secretFields, ['apiKey', 'webhookSecret']);
    assert.equal(mockView.status, 'active');
    // public fields can never carry secrets
    const bad = await admin.put('/api/v1/admin/payment-gateways/mock').send({ mode: 'test', publicConfig: { apiKey: 'x' } });
    assert.equal(bad.status, 400);
    // audit trail names changed fields, never values
    const audits = await db("SELECT diff::text AS d FROM audit_log WHERE action = 'payments.gateway.save'");
    assert.ok(audits.length && audits.every((a) => !a.d.includes(f.MOCK.apiKey)));
    assert.match(audits[0].d, /apiKey:updated/);
    // tampering / another key → refused, not garbage
    const box = require('../../src/integrations/payments/secretBox');
    assert.deepEqual(box.decryptJson(row.secrets_ciphertext, 'mock'), { apiKey: f.MOCK.apiKey, webhookSecret: f.MOCK.webhookSecret });
    assert.throws(() => box.decryptJson(row.secrets_ciphertext, 'ameriabank'), /cannot be decrypted/);
    const parts = row.secrets_ciphertext.split(':'); parts[4] = Buffer.from('tampered').toString('base64');
    assert.throws(() => box.decryptJson(parts.join(':'), 'mock'), /cannot be decrypted/);
    // logger redaction covers credential keys
    const { REDACT } = { REDACT: require('fs').readFileSync(require.resolve('../../src/config/logger'), 'utf8') };
    for (const k of ['*.secrets', '*.apiKey', '*.webhookSecret', '*.password']) assert.ok(REDACT.includes(`'${k}'`), k);
  });

  it('settings rules: placeholder bank adapters cannot be activated; mock cannot run in production mode; edits require a new test', async () => {
    const save = await admin.put('/api/v1/admin/payment-gateways/ameriabank').send({ mode: 'test', publicConfig: { username: 'shop' }, secrets: { clientId: 'cid-123', password: 'pw-secret-1' } });
    assert.equal(save.status, 200); assert.equal(save.body.status, 'awaiting_adapter');
    const test = await admin.post('/api/v1/admin/payment-gateways/ameriabank/test');
    assert.equal(test.body.ok, false); assert.match(test.body.message, /official API specification/);
    const act = await admin.post('/api/v1/admin/payment-gateways/ameriabank/activate');
    assert.equal(act.status, 409); assert.equal(act.body.error.code, 'ADAPTER_NOT_IMPLEMENTED');
    assert.equal((await admin.put('/api/v1/admin/payment-gateways/mock').send({ mode: 'production', publicConfig: { merchantId: f.MOCK.merchantId } })).status, 400);
    // keep secrets ("" / omitted) while changing a public field → stays complete; test result reset → must re-test before activation
    const resave = await admin.put('/api/v1/admin/payment-gateways/mock').send({ mode: 'test', publicConfig: { merchantId: f.MOCK.merchantId }, secrets: { apiKey: '' } });
    assert.equal(resave.status, 200); assert.deepEqual(resave.body.missing, []);
    assert.equal(resave.body.config.lastTest, null);
    // wrong credentials fail the connection test
    await admin.put('/api/v1/admin/payment-gateways/mock').send({ mode: 'test', publicConfig: { merchantId: f.MOCK.merchantId }, secrets: { apiKey: 'mock_sk_wrong_00000' } });
    const bad = await admin.post('/api/v1/admin/payment-gateways/mock/test');
    assert.equal(bad.body.ok, false); assert.match(bad.body.message, /not accepted/);
    // restore working config for any later test
    await f.mockGateway(app);
  });

  it('card data is never stored: events and bank responses are redacted, DB guards reject card numbers', async () => {
    const rows = await db("SELECT payload_redacted::text AS p FROM payment_events UNION ALL SELECT COALESCE(provider_response::text, '') FROM payments");
    assert.ok(rows.every((r) => !/4111111111111111|cvv|cvc/i.test(r.p)));
    await assert.rejects(h.db().query(`INSERT INTO payment_events (provider, provider_event_id, event_type, signature_valid, payload_redacted, payload_sha256)
       VALUES ('card_gateway','x','paid',true,'{"x":"4111111111111111"}','h')`), /payment_events_no_pan/);
    await assert.rejects(h.db().query(`UPDATE payments SET provider_response = '{"pan":"4111111111111111"}' WHERE id = (SELECT MIN(id) FROM payments)`), /payments_provider_response_no_pan/);
  });

  it('online payments switched off → card not offered and checkout refuses it', async () => {
    await admin.patch('/api/v1/admin/settings/payments/card_gateway').send({ is_enabled: false });
    const boot = await request(app).get('/api/v1/public/bootstrap');
    assert.equal(boot.body.paymentMethods.find((m) => m.method === 'card').available, false);
    const g = f.guest(app);
    await g.call('post', '/api/v1/cart/items', { variantId: p.variantId, quantity: 1 });
    const r = await f.placeOrder(g, { paymentMethod: 'card' });
    assert.equal(r.status, 503); assert.equal(r.body.error.code, 'PAYMENT_METHOD_NOT_CONFIGURED');
    await admin.patch('/api/v1/admin/settings/payments/card_gateway').send({ is_enabled: true });
  });
});
