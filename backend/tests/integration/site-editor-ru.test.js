'use strict';
/**
 * Regression (QA: the website editor only offered Armenian and English): Russian overrides can be saved in the
 * draft, survive a reload, are published per locale, and leave Armenian/English values untouched. Keys without a
 * Russian override are not sent, so the storefront keeps its own fallback (ru.json → en.json).
 */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const h = require('../helpers/harness');
const f = require('../helpers/fixtures');

describe('website editor: Russian text', () => {
  let app; let admin;
  before(async () => { app = await h.start(); admin = await f.client(app, await f.userWithRole('administrator')); });
  after(() => h.stop());

  it('saves, reloads and publishes Russian overrides without touching hy/en', async () => {
    const d0 = (await admin.get('/api/v1/admin/site-editor/draft')).body;
    const doc = { ...d0.document, text: { ...(d0.document.text || {}),
      'hy|all|nav.home': 'Գլխավոր (թեստ)', 'en|all|nav.home': 'Home (test)',
      'ru|all|nav.home': 'Главная (тест)', 'ru|all|home.hero.title': 'Тестовый заголовок' },
    images: { ...(d0.document.images || {}), 'all|lab.jpg': { alt_hy: 'Լաբ', alt_en: 'Lab', alt_ru: 'Лаборатория' } } };
    const s = await admin.put('/api/v1/admin/site-editor/draft').send({ document: doc, version: d0.version });
    assert.equal(s.status, 200, JSON.stringify(s.body));

    const d1 = (await admin.get('/api/v1/admin/site-editor/draft')).body.document; // reopen
    assert.equal(d1.text['ru|all|nav.home'], 'Главная (тест)');
    assert.equal(d1.text['ru|all|home.hero.title'], 'Тестовый заголовок');
    assert.equal(d1.text['hy|all|nav.home'], 'Գլխավոր (թեստ)');
    assert.equal(d1.text['en|all|nav.home'], 'Home (test)');

    const p = await admin.post('/api/v1/admin/site-editor/publish').send({ note: 'ru test' });
    assert.equal(p.status, 200, JSON.stringify(p.body));

    const view = async (locale) => (await request(app).get(`/api/v1/public/site-content?locale=${locale}`).set('X-Locale', locale)).body;
    const ru = await view('ru'); const hy = await view('hy'); const en = await view('en');
    assert.equal(ru.text.all['nav.home'], 'Главная (тест)');
    assert.equal(ru.text.all['home.hero.title'], 'Тестовый заголовок');
    assert.equal(ru.images['all|lab.jpg'].alt, 'Лаборатория');
    assert.equal(hy.text.all['nav.home'], 'Գլխավոր (թեստ)');
    assert.equal(en.text.all['nav.home'], 'Home (test)');
    assert.equal(hy.text.all['home.hero.title'], undefined, 'Russian edit must not leak into other locales');
    assert.equal(ru.text.all['nav.shop'], undefined, 'keys without a Russian override use the storefront fallback');
  });

  it('rejects unknown locales', async () => {
    const d0 = (await admin.get('/api/v1/admin/site-editor/draft')).body;
    const r = await admin.put('/api/v1/admin/site-editor/draft').send({ document: { ...d0.document, text: { 'de|all|nav.home': 'x' } }, version: d0.version });
    assert.equal(r.status, 422);
  });
});
