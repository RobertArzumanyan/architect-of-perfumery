'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');

describe('auth: registration, login, sessions, lockout', () => {
  let app;
  before(async () => { app = await h.start(); });
  after(h.stop);

  it('registers, returns a web session cookie + CSRF token, and /me reflects it', async () => {
    const agent = request.agent(app);
    const r = await agent.post('/api/v1/auth/register').send({ email: 'New@Test.Local', password: 'long-enough-pass', firstName: 'Ani', lastName: 'K' });
    assert.equal(r.status, 201);
    assert.ok(r.headers['set-cookie'].some((c) => c.startsWith('aop_session=') && /HttpOnly/i.test(c)));
    assert.equal(r.body.token, undefined, 'web clients never receive the raw token');
    const me = await agent.get('/api/v1/auth/me');
    assert.equal(me.body.user.email, 'new@test.local');
    // the web app prefills checkout / booking forms from these camelCase fields
    assert.equal(me.body.user.firstName, 'Ani');
    assert.equal(me.body.user.lastName, 'K');
  });

  it('rejects duplicate email', async () => {
    const r = await request(app).post('/api/v1/auth/register').send({ email: 'new@test.local', password: 'long-enough-pass', firstName: 'A', lastName: 'B' });
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, 'EMAIL_TAKEN');
  });

  it('mobile login returns a bearer token that works without cookies', async () => {
    const r = await request(app).post('/api/v1/auth/login').set('X-Client', 'mobile').send({ email: 'new@test.local', password: 'long-enough-pass' });
    assert.equal(r.status, 200);
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${r.body.token}`);
    assert.equal(me.body.user.email, 'new@test.local');
  });

  it('cookie-authenticated writes require the CSRF header', async () => {
    const agent = request.agent(app);
    const login = await agent.post('/api/v1/auth/login').send({ email: 'new@test.local', password: 'long-enough-pass' });
    const noCsrf = await agent.patch('/api/v1/account/profile').send({ firstName: 'X' });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.body.error.code, 'CSRF_TOKEN_INVALID');
    const ok = await agent.patch('/api/v1/account/profile').set('X-CSRF-Token', login.body.csrfToken).send({ firstName: 'X' });
    assert.equal(ok.status, 200);
  });

  it('wrong password → 401 INVALID_CREDENTIALS; 5 failures lock the account', async () => {
    for (let i = 0; i < 5; i += 1) {
      const r = await request(app).post('/api/v1/auth/login').send({ email: 'new@test.local', password: 'wrong' });
      assert.equal(r.status, 401);
    }
    const locked = await request(app).post('/api/v1/auth/login').send({ email: 'new@test.local', password: 'long-enough-pass' });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.error.code, 'ACCOUNT_TEMPORARILY_LOCKED');
  });

  it('error messages follow X-Locale and default to English', async () => {
    const en = await request(app).post('/api/v1/auth/login').send({ email: 'nobody@test.local', password: 'x' });
    assert.match(en.body.error.message, /Incorrect email or password/);
    const hy = await request(app).post('/api/v1/auth/login').set('X-Locale', 'hy').send({ email: 'nobody@test.local', password: 'x' });
    assert.match(hy.body.error.message, /գաղտնաբառը սխալ է/);
    const accept = await request(app).post('/api/v1/auth/login').set('Accept-Language', 'hy-AM').send({ email: 'nobody@test.local', password: 'x' });
    assert.match(accept.body.error.message, /Incorrect/, 'Accept-Language must be ignored (English default)');
  });

  it('forgot-password never reveals whether an account exists', async () => {
    const a = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'new@test.local' });
    const b = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@test.local' });
    assert.equal(a.status, 204); assert.equal(b.status, 204);
  });
});
