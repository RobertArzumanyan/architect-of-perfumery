'use strict';
const { withTransaction, many } = require('../../database/db');
const repo = require('./settings.repository');
const themeCache = require('./theme.cache');
const audit = require('../../services/audit');
const rules = require('../../services/businessRules');
const { E } = require('../../utils/errors');

async function bootstrap(locale) {
  const s = await repo.get(null);
  const theme = s.christmas_mode ? 'christmas' : 'regular';
  const [deliveryMethods, giftWrapOptions] = await Promise.all([
    many(null, `SELECT d.id, d.key, d.price_amd, d.free_from_amd, d.requires_address,
                       COALESCE(t.name, te.name) AS name, COALESCE(t.info, te.info) AS info
                  FROM delivery_methods d
                  LEFT JOIN delivery_method_translations t ON t.delivery_method_id = d.id AND t.locale = $1
                  LEFT JOIN delivery_method_translations te ON te.delivery_method_id = d.id AND te.locale = 'en'
                 WHERE d.is_active ORDER BY d.sort`, [locale]),
    many(null, `SELECT g.id, g.key, g.price_amd, g.theme, m.url AS image_url,
                       COALESCE(t.name, te.name) AS name, COALESCE(t.description, te.description) AS description
                  FROM gift_wrap_options g
                  LEFT JOIN media m ON m.id = g.media_id
                  LEFT JOIN gift_wrap_option_translations t ON t.gift_wrap_option_id = g.id AND t.locale = $1
                  LEFT JOIN gift_wrap_option_translations te ON te.gift_wrap_option_id = g.id AND te.locale = 'en'
                 WHERE g.is_active AND (g.theme = 'any' OR (g.theme = 'christmas' AND $2))
                 ORDER BY g.sort`, [locale, s.christmas_mode]),
  ]);
  const promo = require('../promotions/promotions.service');
  const providers = require('../../integrations/payments');
  const payRows = await many(null, 'SELECT provider, is_enabled FROM payment_settings ORDER BY provider');
  const METHOD = { cod: 'cod', idram: 'idram', card_gateway: 'card' };
  // Shown in 42 Checkout: enabled by the admin (A8) AND ready (card: an active, verified gateway; idram: credentials).
  const paymentMethods = await Promise.all(payRows.filter((r) => METHOD[r.provider]).map(async (r) => {
    const method = METHOD[r.provider];
    const ready = method === 'cod' ? true : await providers.isAvailable(providers.forMethod(method)).catch(() => false);
    return { method, enabled: r.is_enabled, available: r.is_enabled && ready };
  }));
  const legal = require('../legal/legal.service');
  const available = paymentMethods.filter((m) => m.available).map((m) => m.method);
  const [policies, business, paymentBrands] = await Promise.all([legal.publicList(locale), legal.publicProfile(locale), legal.publicBrands(available)]);
  return {
    theme, themeVersion: s.theme_version,
    locales: ['en', 'hy', 'ru'], defaultLocale: 'en',
    storeName: s.store_name, currency: s.currency,
    holidayCountdownAt: s.holiday_countdown_at,
    activePromotion: await promo.activePublicSummary(locale),
    deliveryMethods, giftWrapOptions, paymentMethods,
    // Merchant (VPOS) compliance: published policies, public business contacts, logos of the working payment methods.
    legal: { policies }, business, paymentBrands,
  };
}

async function setChristmasMode(enabled, actor, ip) {
  const result = await withTransaction(async (c) => {
    const before = await repo.get(c);
    const after = await repo.setChristmasMode(c, enabled, actor.id);
    await audit.log(c, { actorId: actor.id, action: 'theme.toggle', entity: 'site_settings', entityId: 1, diff: { christmas_mode: [before.christmas_mode, enabled] }, ip });
    await repo.notifyThemeChanged(c, after.theme_version); // delivered on COMMIT
    return after;
  });
  await themeCache.refresh();
  return { theme: result.christmas_mode ? 'christmas' : 'regular', themeVersion: result.theme_version };
}

const ALLOWED = ['store_name', 'contact_email', 'launch_mode', 'holiday_countdown_at', 'reservation_ttl_minutes'];
async function update(patch, actor, ip) {
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => ALLOWED.includes(k)));
  return withTransaction(async (c) => {
    const before = await repo.get(c);
    const after = await repo.update(c, clean);
    await audit.log(c, { actorId: actor.id, action: 'settings.update', entity: 'site_settings', entityId: 1, diff: { before: pick(before, clean), after: clean }, ip });
    return after;
  });
}
const pick = (o, keys) => Object.fromEntries(Object.keys(keys).map((k) => [k, o[k]]));

async function updateRule(key, value, approved, actor, ip) {
  const row = await withTransaction(async (c) => {
    const r = await repo.updateRule(c, key, value, approved, actor.id);
    if (!r) throw E.notFound('RULE_NOT_FOUND');
    await audit.log(c, { actorId: actor.id, action: 'business_rule.update', entity: 'business_rules', entityId: key, diff: { value, approved }, ip });
    return r;
  });
  await rules.invalidate(); // after commit, so the reload sees the new value
  return row;
}

module.exports = { bootstrap, setChristmasMode, update, updateRule, listRules: () => repo.listRules(null), get: () => repo.get(null) };
