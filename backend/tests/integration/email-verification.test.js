'use strict';
/** Registration → verification e-mail → link → verified; used / expired / invalid links; resend; sign-in unchanged. */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');

describe('e-mail verification after registration', () => {
  let app;
  before(async () => { app = await h.start(); });
  after(h.stop);
  const db = (sql, args) => h.db().query(sql, args).then((r) => r.rows);
  const tokenFrom = (row) => /\/verify-email\/([A-Za-z0-9_-]+)/.exec(row.payload.url)[1];
  const mails = (email) => db("SELECT template_key, locale, payload FROM email_outbox WHERE to_email = $1 AND template_key = 'email_verification' ORDER BY id", [email]);
  const register = (email, locale = 'ru') => request(app).post('/api/v1/auth/register').set('X-Client', 'mobile').set('X-Locale', locale)
    .send({ email, password: 'long-enough-pass', firstName: 'Тест', lastName: 'Клиент' });

  let bearer; let token;
  it('registration queues one verification e-mail with a localized link; the account starts unverified', async () => {
    const r = await register('verify1@test.local');
    assert.equal(r.status, 201);
    bearer = r.body.token;
    const m = await mails('verify1@test.local');
    assert.equal(m.length, 1); assert.equal(m[0].locale, 'ru');
    assert.match(m[0].payload.url, /\/ru\/verify-email\/[A-Za-z0-9_-]{20,}$/);
    token = tokenFrom(m[0]);
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${bearer}`);
    assert.equal(me.body.user.emailVerified, false);
    const [stored] = await db("SELECT token_hash FROM email_verifications ev JOIN users u ON u.id = ev.user_id WHERE u.email = 'verify1@test.local'");
    assert.notEqual(stored.token_hash, token, 'only the hash is stored');
  });

  it('unverified users can still sign in (access rules unchanged)', async () => {
    const r = await request(app).post('/api/v1/auth/login').send({ email: 'verify1@test.local', password: 'long-enough-pass' });
    assert.equal(r.status, 200);
  });

  it('the link verifies the right account; opening it again is harmless', async () => {
    let r = await request(app).post('/api/v1/auth/verify-email').send({ token });
    assert.equal(r.status, 200); assert.equal(r.body.status, 'verified');
    const [u] = await db("SELECT email_verified_at FROM users WHERE email = 'verify1@test.local'");
    assert.ok(u.email_verified_at);
    r = await request(app).post('/api/v1/auth/verify-email').send({ token });
    assert.equal(r.status, 200); assert.equal(r.body.status, 'already_verified');
    const [u2] = await db("SELECT email_verified_at FROM users WHERE email = 'verify1@test.local'");
    assert.equal(+u2.email_verified_at, +u.email_verified_at, 'verification time unchanged');
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${bearer}`);
    assert.equal(me.body.user.emailVerified, true);
    const again = await request(app).post('/api/v1/auth/resend-verification').set('Authorization', `Bearer ${bearer}`);
    assert.equal(again.body.status, 'already_verified');
  });

  it('invalid and expired links are refused clearly', async () => {
    let r = await request(app).post('/api/v1/auth/verify-email').set('X-Locale', 'hy').send({ token: 'x'.repeat(43) });
    assert.equal(r.status, 400); assert.equal(r.body.error.code, 'VERIFICATION_TOKEN_INVALID');
    assert.equal(r.body.error.message, 'Հաստատման այս հղումը վավեր չէ։');
    const reg = await register('verify2@test.local', 'en');
    const t2 = tokenFrom((await mails('verify2@test.local'))[0]);
    await db("UPDATE email_verifications SET expires_at = now() - interval '1 minute' WHERE email = 'verify2@test.local'");
    r = await request(app).post('/api/v1/auth/verify-email').send({ token: t2 });
    assert.equal(r.status, 400); assert.equal(r.body.error.code, 'VERIFICATION_TOKEN_EXPIRED');
    const [u] = await db("SELECT email_verified_at FROM users WHERE email = 'verify2@test.local'");
    assert.equal(u.email_verified_at, null);

    // resend: at most once a minute, then a fresh link; the replaced link stops working
    const auth = `Bearer ${reg.body.token}`;
    await db("UPDATE email_verifications SET created_at = now() WHERE email = 'verify2@test.local'");
    r = await request(app).post('/api/v1/auth/resend-verification').set('Authorization', auth);
    assert.equal(r.status, 429); assert.equal(r.body.error.code, 'VERIFICATION_RESEND_TOO_SOON');
    await db("UPDATE email_verifications SET created_at = now() - interval '2 minutes' WHERE email = 'verify2@test.local'");
    r = await request(app).post('/api/v1/auth/resend-verification').set('Authorization', auth);
    assert.equal(r.status, 200); assert.equal(r.body.status, 'sent');
    const m = await mails('verify2@test.local');
    assert.equal(m.length, 2);
    const t3 = tokenFrom(m[1]);
    r = await request(app).post('/api/v1/auth/verify-email').send({ token: t3 });
    assert.equal(r.body.status, 'verified');
    assert.equal((await request(app).post('/api/v1/auth/resend-verification')).status, 401, 'resend needs a signed-in user');
  });

  it('the e-mail renders in each language with the link', async () => {
    const tpl = require('../../src/integrations/email/templates');
    for (const [l, re] of [['en', /Confirm your e-mail/], ['hy', /Հաստատեք/], ['ru', /Подтвердите/]]) {
      const m = await tpl.render('email_verification', l, { firstName: 'A', url: 'https://example.test/verify-email/abc', hours: 24 });
      assert.match(m.subject, re); assert.match(m.text || m.body || '', /verify-email\/abc/);
    }
  });
});
