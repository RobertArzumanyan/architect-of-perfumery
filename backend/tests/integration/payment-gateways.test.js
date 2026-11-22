'use strict';
/**
 * Gateway adapter contract. Every adapter registered in src/integrations/payments/gateways must satisfy it.
 * Implemented adapters run the full lifecycle against their TEST environment (mock: the local simulated bank).
 * To certify a real bank adapter, run this file with its sandbox credentials, e.g.
 *   GATEWAY_CONTRACT=ameriabank GATEWAY_CONTRACT_CONFIG='{"username":"…"}' GATEWAY_CONTRACT_SECRETS='{"clientId":"…","password":"…"}' npm test
 * (never with production credentials: the contract creates real test transactions).
 */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('payment gateway adapter contract', () => {
  let gateways;
  before(async () => { await h.start(); gateways = require('../../src/integrations/payments/gateways'); });
  after(h.stop);

  it('every adapter declares the interface and a sane field list', () => {
    for (const g of gateways.list()) {
      for (const k of ['key', 'label', 'description']) assert.equal(typeof g[k], 'string', `${g.key}.${k}`);
      assert.equal(typeof g.implemented, 'boolean');
      assert.ok(Array.isArray(g.modes) && g.modes.length && g.modes.every((m) => ['test', 'production'].includes(m)));
      for (const fn of ['initPayment', 'getStatus', 'refund', 'testConnection']) assert.equal(typeof g[fn], 'function', `${g.key}.${fn}`);
      const names = new Set();
      for (const fld of g.fields) {
        assert.ok(/^[a-zA-Z][a-zA-Z0-9]*$/.test(fld.name) && !names.has(fld.name), `${g.key} field ${fld.name}`);
        names.add(fld.name);
        if (/password|secret|key/i.test(fld.name)) assert.equal(fld.secret, true, `${g.key}.${fld.name} must be secret`);
      }
    }
  });

  it('placeholder bank adapters refuse every network operation (no invented API calls)', async () => {
    for (const g of gateways.list().filter((x) => !x.implemented)) {
      for (const fn of ['initPayment', 'getStatus', 'refund', 'testConnection']) {
        await assert.rejects(g[fn]({ mode: 'test', config: {}, secrets: {} }, {}), (e) => e.kind === 'not_implemented', `${g.key}.${fn}`);
      }
    }
  });

  it('implemented adapters: init (idempotent) → status pending → paid at the bank → status paid → refund → refunded', async () => {
    const key = process.env.GATEWAY_CONTRACT || 'mock';
    const g = gateways.get(key);
    assert.ok(g && g.implemented, `adapter ${key} not implemented`);
    const ctx = key === 'mock'
      ? { mode: 'test', config: { merchantId: f.MOCK.merchantId }, secrets: { apiKey: f.MOCK.apiKey, webhookSecret: f.MOCK.webhookSecret } }
      : { mode: 'test', config: JSON.parse(process.env.GATEWAY_CONTRACT_CONFIG || '{}'), secrets: JSON.parse(process.env.GATEWAY_CONTRACT_SECRETS || '{}') };
    assert.equal((await g.testConnection(ctx)).ok, true);
    const payment = { id: 1, payment_ref: f.uuid(), amount_amd: 10, currency: 'AMD', provider_payment_id: null };
    const args = { payment, order: { order_number: '#TEST' }, description: 'Contract test', returnUrl: 'http://localhost/r', callbackUrl: 'http://localhost/c', locale: 'en' };
    const a = await g.initPayment(ctx, args);
    const b = await g.initPayment(ctx, args);
    assert.ok(a.redirectUrl && a.providerPaymentId);
    assert.equal(b.providerPaymentId, a.providerPaymentId, 'same merchant reference must not create a second transaction');
    payment.provider_payment_id = a.providerPaymentId;
    const s1 = await g.getStatus(ctx, { payment });
    assert.equal(s1.status, 'pending'); assert.equal(s1.amount, 10); assert.equal(s1.currency, 'AMD');
    if (key !== 'mock') return; // paying requires a human on the bank's test page
    await h.db().query("UPDATE payment_mock_gateway_transactions SET status = 'paid' WHERE bank_payment_id = $1", [a.providerPaymentId]);
    assert.equal((await g.getStatus(ctx, { payment })).status, 'paid');
    await g.refund(ctx, { payment, amount: 10 });
    const s3 = await g.getStatus(ctx, { payment });
    assert.equal(s3.status, 'refunded'); assert.equal(s3.refundedAmount, 10);
    await assert.rejects(g.refund(ctx, { payment, amount: 1 }), (e) => e.kind === 'rejected');
    await assert.rejects(g.testConnection({ ...ctx, secrets: { ...ctx.secrets, apiKey: 'wrong' } }), (e) => e.kind === 'auth');
  });
});
