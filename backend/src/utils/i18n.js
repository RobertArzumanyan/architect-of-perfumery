'use strict';
/**
 * Server-side message catalogue for API error messages and emails (en default, hy, ru).
 * The canonical UI copy lives in the frontend; these strings are system messages.
 * Armenian strings here are part of the EN/HY review sheet (decision D21).
 */
const catalogue = {
  en: require('../locales/en.json'),
  hy: require('../locales/hy.json'),
  ru: require('../locales/ru.json'),
};

function lookup(dict, key) {
  return key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), dict);
}

function translate(locale, key, fallback, vars) {
  let s = lookup(catalogue[locale] || catalogue.en, key) ?? lookup(catalogue.en, key) ?? fallback ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{{${k}}}`, String(v));
  return s;
}

module.exports = { translate };
