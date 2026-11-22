'use strict';
/**
 * Homepage = ordered sections for the active theme (A4). Sections that show catalogue data are resolved here,
 * so web and mobile clients get one response with everything the section renders.
 */
const repo = require('./cms.repository');
const catalog = require('../catalog/catalog.service');
const themeCache = require('../settings/theme.cache');
const settingsRepo = require('../settings/settings.repository');
const rules = require('../../services/businessRules');
const { E } = require('../../utils/errors');

const FEATURED_COUNT = 4;      // Figma 06: four cards
const COLLECTION_TILES = 3;    // Figma 05: three tiles

async function includePlaceholders() {
  const s = await settingsRepo.get(null);
  return !(s.launch_mode && (await rules.get('catalog.hide_placeholders_in_launch_mode', true)));
}

const RESOLVERS = {
  async new_collections(section, ctx) {
    const rows = await repo.featuredCollections(ctx.locale, { christmas: ctx.theme === 'christmas', includePlaceholders: ctx.placeholders, limit: COLLECTION_TILES });
    return { collections: rows.map((c) => ({ slug: c.slug, name: c.name, imageUrl: c.image_url, isPlaceholder: c.is_placeholder })) };
  },
  async featured(section, ctx) {
    const tag = (section.config && section.config.tag) || section.content.source || undefined;
    const { items } = await catalog.list({ collection: [], category: [], gender: [], family: [], intensity: [], notes: [], tag, sort: 'name', page: 1, page_size: FEATURED_COUNT }, ctx.locale, ctx.userId);
    return { products: items };
  },
  async gift_wrapping(section, ctx) {
    const rows = await repo.wrapOptions(ctx.locale, 'christmas');
    return { wraps: rows.map((w) => ({ key: w.key, name: w.name, description: w.description, price: w.price_amd, imageUrl: w.image_url })) };
  },
};

async function homepage(locale, userId, themeOverride = null) {
  const theme = themeOverride || (await themeCache.current()).theme;
  const ctx = { theme, locale, userId, placeholders: await includePlaceholders() };
  const rows = await repo.homepageSections(theme, locale);
  const sections = await Promise.all(rows.map(async (s) => {
    const data = RESOLVERS[s.key] ? await RESOLVERS[s.key](s, ctx) : {};
    return { key: s.key, sort: s.sort, isPlaceholder: s.is_placeholder, config: s.config || {}, content: s.content, data };
  }));
  return { theme, sections };
}

async function page(slug, locale) {
  const p = await repo.pageBySlug(slug, locale);
  if (!p) throw E.notFound('PAGE_NOT_FOUND');
  return {
    slug: p.slug, template: p.template, isPlaceholder: p.is_placeholder, updatedAt: p.updated_at,
    title: p.title, body: p.body, seoTitle: p.seo_title, seoDescription: p.seo_description,
  };
}

async function collections(locale) {
  const { theme } = await themeCache.current();
  const rows = await repo.featuredCollections(locale, { christmas: theme === 'christmas', includePlaceholders: await includePlaceholders(), limit: 24 });
  return rows.map((c) => ({ slug: c.slug, name: c.name, imageUrl: c.image_url, isPlaceholder: c.is_placeholder }));
}

module.exports = { homepage, page, collections };
