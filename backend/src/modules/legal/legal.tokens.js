'use strict';
/**
 * {{tokens}} used by the legal policies. Each token resolves, per language, either from the business profile
 * (Admin → Legal → Business details) or from data the system already holds (delivery methods and prices, enabled
 * payment methods, booking rules, reservation time). A token that cannot be resolved returns null: the policy
 * cannot be published until the missing information is entered — nothing is ever invented or shown as a placeholder.
 */
const { one, many } = require('../../database/db');
const LOCALES = ['hy', 'ru', 'en'];

const money = (n) => `${Math.round(Number(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ֏ (AMD)`;
const ruPlural = (n, [one_, few, many_]) => { const r = new Intl.PluralRules('ru').select(n); return r === 'one' ? one_ : r === 'few' ? few : many_; };
const UNITS = {
  minute: { hy: () => 'րոպե', ru: (n) => ruPlural(n, ['минута', 'минуты', 'минут']), en: (n) => (n === 1 ? 'minute' : 'minutes') },
  hour: { hy: () => 'ժամ', ru: (n) => ruPlural(n, ['час', 'часа', 'часов']), en: (n) => (n === 1 ? 'hour' : 'hours') },
  month: { hy: () => 'ամիս', ru: (n) => ruPlural(n, ['месяц', 'месяца', 'месяцев']), en: (n) => (n === 1 ? 'month' : 'months') },
};
/** "90 minutes" / "2 hours". Russian uses the nominative («отводится 30 минут», «за 24 часа до визита»). */
const duration = (minutes, locale) => {
  if (minutes % 60 === 0 && minutes >= 60) { const h = minutes / 60; return `${h} ${UNITS.hour[locale](h)}`; }
  return `${minutes} ${UNITS.minute[locale](minutes)}`;
};

const PAYMENT_NAMES = {
  card: { hy: 'բանկային քարտ (ArCa, Visa, Mastercard)՝ բանկի պաշտպանված վճարային էջում', ru: 'банковская карта (ArCa, Visa, Mastercard) на защищённой платёжной странице банка', en: 'bank card (ArCa, Visa, Mastercard) on the bank\'s secure payment page' },
  idram: { hy: 'Idram էլեկտրոնային դրամապանակ', ru: 'электронный кошелёк Idram', en: 'Idram e-wallet' },
  cod: { hy: 'կանխիկ՝ առաքման պահին', ru: 'наличными при получении', en: 'cash on delivery' },
};
const FREE = { hy: 'անվճար', ru: 'бесплатно', en: 'free' };
const FREE_FROM = { hy: (a) => `անվճար՝ ${a}-ից սկսած պատվերների համար`, ru: (a) => `бесплатно для заказов от ${a}`, en: (a) => `free for orders from ${a}` };
const NO_EXPIRY = { hy: 'անժամկետ', ru: 'бессрочно', en: 'no expiry date' };

const text = (v, l) => (v && typeof v === 'object' ? (typeof v[l] === 'string' && v[l].trim() ? v[l].trim() : null) : null);
const plain = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
const posInt = (v) => (Number.isInteger(v) && v > 0 ? v : (typeof v === 'string' && /^\d+$/.test(v) && +v > 0 ? +v : null));

/** Token catalogue: key → { label (Admin, Armenian), source, resolve(ctx, locale) }. */
const TOKENS = {
  'company.brand': { label: 'Խանութի անվանումը', source: 'settings', resolve: (c) => plain(c.settings.store_name) },
  'company.legalName': { label: 'Ընկերության իրավաբանական անվանումը', source: 'profile', resolve: (c, l) => text(c.profile.legal_name, l) },
  'company.taxId': { label: 'ՀՎՀՀ', source: 'profile', resolve: (c) => plain(c.profile.tax_id) },
  'company.registrationNumber': { label: 'Պետական գրանցման համարը', source: 'profile', resolve: (c) => plain(c.profile.registration_number) },
  'company.legalAddress': { label: 'Իրավաբանական հասցեն', source: 'profile', resolve: (c, l) => text(c.profile.legal_address, l) },
  'company.address': { label: 'Գործունեության վայրի (խանութ/լաբորատորիա) հասցեն', source: 'profile', resolve: (c, l) => text(c.profile.address, l) },
  'contact.phone': { label: 'Հեռախոսահամարը', source: 'profile', resolve: (c) => plain(c.profile.phone) },
  'contact.email': { label: 'Էլ. փոստը', source: 'profile', resolve: (c) => plain(c.profile.email) },
  'contact.hours': { label: 'Աշխատանքային ժամերը', source: 'profile', resolve: (c, l) => text(c.profile.working_hours, l) },
  'returns.periodDays': { label: 'Վերադարձի հայտի ժամկետը (օր)', source: 'conditions', resolve: (c) => posInt(c.cond.returns_period_days) },
  'returns.conditions': { label: 'Պատշաճ որակի ապրանքի վերադարձի պայմանները', source: 'conditions', resolve: (c, l) => text(c.cond.returns_conditions, l) },
  'refund.processingDays': { label: 'Գումարի վերադարձը նախաձեռնելու ժամկետը (աշխ. օր)', source: 'conditions', resolve: (c) => posInt(c.cond.refund_processing_days) },
  'refund.codMethod': { label: 'Կանխիկ վճարված պատվերների գումարի վերադարձի եղանակը', source: 'conditions', resolve: (c, l) => text(c.cond.refund_cod_method, l) },
  'order.cancellation': { label: 'Պատվերի չեղարկումը հաճախորդի կողմից (մինչև երբ, ինչպես)', source: 'conditions', resolve: (c, l) => text(c.cond.order_cancellation, l) },
  'complaints.responseDays': { label: 'Բողոքներին պատասխանելու ժամկետը (աշխ. օր)', source: 'conditions', resolve: (c) => posInt(c.cond.complaints_response_days) },
  'delivery.area': { label: 'Առաքման տարածքը', source: 'conditions', resolve: (c, l) => text(c.cond.delivery_area, l) },
  'delivery.timeframe': { label: 'Առաքման ժամկետները', source: 'conditions', resolve: (c, l) => text(c.cond.delivery_timeframe, l) },
  'booking.payment': { label: 'Լաբորատորիայի այցի վճարման կարգը', source: 'conditions', resolve: (c, l) => text(c.cond.booking_payment, l) },
  'privacy.retention': { label: 'Անձնական տվյալների պահպանման ժամկետները', source: 'conditions', resolve: (c, l) => text(c.cond.privacy_retention, l) },
  'delivery.methods': {
    label: 'Առաքման եղանակները և գները (Admin → Delivery settings)', source: 'system',
    resolve: (c, l) => {
      if (!c.delivery.length) return null;
      const rows = c.delivery.map((d) => {
        const name = d.names[l]; if (!name) return null;
        const price = d.price_amd > 0 ? money(d.price_amd) : FREE[l];
        return `- ${name} — ${price}${d.free_from_amd ? `; ${FREE_FROM[l](money(d.free_from_amd))}` : ''}`;
      });
      return rows.includes(null) ? null : rows.join('\n');
    },
  },
  'payment.methods': {
    label: 'Վճարման եղանակները (միացված և աշխատող)', source: 'system',
    resolve: (c, l) => (c.payments.length ? c.payments.map((m) => `- ${PAYMENT_NAMES[m][l]}`).join('\n') : null),
  },
  'order.paymentWindow': { label: 'Առցանց վճարման ժամանակը (Settings → reservation)', source: 'system', resolve: (c, l) => duration(c.settings.reservation_ttl_minutes, l) },
  'booking.cancellationWindow': { label: 'Ամրագրման առցանց չեղարկման ժամկետը', source: 'conditions', resolve: (c, l) => (c.booking && c.booking.cancel_window_min > 0 ? duration(c.booking.cancel_window_min, l) : null) },
  'booking.duration': { label: 'Այցի տևողությունը', source: 'system', resolve: (c, l) => (c.booking ? duration(c.booking.duration_min, l) : null) },
  'booking.maxParticipants': { label: 'Մասնակիցների առավելագույն քանակը', source: 'system', resolve: (c) => (c.booking ? String(c.booking.max_participants) : null) },
  'booking.price': { label: 'Լաբորատորիայի այցի արժեքը', source: 'conditions', resolve: (c, l) => (c.booking && c.booking.visit_price_amd != null ? (c.booking.visit_price_amd > 0 ? money(c.booking.visit_price_amd) : FREE[l]) : null) },
  'giftcard.validity': {
    label: 'Նվեր քարտի գործողության ժամկետը (Settings → business rule D16, պետք է հաստատված լինի)', source: 'system',
    resolve: (c, l) => {
      const r = c.rules.get('giftcards.expiry_months');
      if (!r || !r.approved) return null;
      if (r.value == null) return NO_EXPIRY[l];
      const n = posInt(r.value); return n ? `${n} ${UNITS.month[l](n)}` : null;
    },
  },
};

/** Loads everything the tokens need in one go. */
async function context(client = null) {
  // Inside a transaction the queries share one client, so they run one after another.
  const run = (fns) => (client ? fns.reduce((p, fn) => p.then(async (acc) => [...acc, await fn()]), Promise.resolve([])) : Promise.all(fns.map((fn) => fn())));
  const [settings, profile, deliveryRows, booking, ruleRows, payRows] = await run([
    () => one(client, 'SELECT store_name, reservation_ttl_minutes FROM site_settings WHERE id = 1'),
    () => one(client, 'SELECT * FROM business_profile WHERE id = 1'),
    () => many(client, `SELECT d.id, d.price_amd, d.free_from_amd, jsonb_object_agg(t.locale, t.name) FILTER (WHERE t.locale IS NOT NULL) AS names
                    FROM delivery_methods d LEFT JOIN delivery_method_translations t ON t.delivery_method_id = d.id
                   WHERE d.is_active GROUP BY d.id ORDER BY d.sort, d.id`),
    () => one(client, "SELECT duration_min, max_participants, cancel_window_min, visit_price_amd FROM booking_services WHERE key = 'lab_visit' AND is_active"),
    () => many(client, "SELECT key, value, approved FROM business_rules WHERE key = 'giftcards.expiry_months'"),
    () => many(client, 'SELECT provider, is_enabled FROM payment_settings'),
  ]);
  const providers = require('../../integrations/payments');
  const METHOD = { card_gateway: 'card', idram: 'idram', cod: 'cod' };
  const payments = [];
  for (const m of ['card', 'idram', 'cod']) {
    const row = payRows.find((r) => METHOD[r.provider] === m);
    if (!row || !row.is_enabled) continue;
    const ok = m === 'cod' ? true : await providers.isAvailable(providers.forMethod(m)).catch(() => false);
    if (ok) payments.push(m);
  }
  return {
    settings, profile: profile || {}, cond: (profile && profile.conditions) || {},
    delivery: deliveryRows.map((d) => ({ ...d, names: d.names || {} })),
    booking, rules: new Map(ruleRows.map((r) => [r.key, r])), payments,
  };
}

const TOKEN_RE = /\{\{\s*([a-zA-Z]+\.[a-zA-Z]+)\s*\}\}/g;
const tokensIn = (s) => [...String(s || '').matchAll(TOKEN_RE)].map((m) => m[1]);

/** All token names used anywhere in a { hy, ru, en } content object. */
function usedTokens(content) {
  const set = new Set();
  for (const l of LOCALES) {
    const c = content[l] || {};
    [c.title, c.summary, ...(c.sections || []).flatMap((s) => [s.title, s.body])].forEach((s) => tokensIn(s).forEach((t) => set.add(t)));
  }
  return [...set];
}

/** Replaces tokens; returns { content, missing: [{ token, locale, label }] }. Unknown tokens count as missing. */
function render(content, ctx) {
  const missing = [];
  const fill = (s, l) => String(s || '').replace(TOKEN_RE, (_, key) => {
    const def = TOKENS[key];
    const v = def ? def.resolve(ctx, l) : null;
    if (v == null) { missing.push({ token: key, locale: l, label: def ? def.label : key, source: def ? def.source : 'unknown' }); return ''; }
    return v;
  });
  const out = {};
  for (const l of LOCALES) {
    const c = content[l] || {};
    out[l] = { title: fill(c.title, l), summary: fill(c.summary, l), sections: (c.sections || []).map((sec) => ({ title: fill(sec.title, l), body: fill(sec.body, l) })) };
  }
  return { content: out, missing };
}

/** Public, non-secret token catalogue for the admin editor. */
const catalogue = () => Object.entries(TOKENS).map(([key, d]) => ({ key, label: d.label, source: d.source }));

module.exports = { TOKENS, LOCALES, context, render, usedTokens, catalogue, money };
