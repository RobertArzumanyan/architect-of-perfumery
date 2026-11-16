'use strict';
/** Data access for public content: CMS pages, homepage sections and the catalogue data some sections show. */
const { one, many } = require('../../database/db');

const pageBySlug = (slug, locale) => one(null, `
  SELECT p.slug, p.template, p.is_placeholder, p.updated_at,
         COALESCE(t.title, te.title) AS title, COALESCE(t.body, te.body) AS body,
         COALESCE(t.seo_title, te.seo_title) AS seo_title, COALESCE(t.seo_description, te.seo_description) AS seo_description
    FROM cms_pages p
    LEFT JOIN cms_page_translations t ON t.page_id = p.id AND t.locale = $2
    LEFT JOIN cms_page_translations te ON te.page_id = p.id AND te.locale = 'en'
   WHERE p.slug = $1 AND p.status = 'published'`, [slug, locale]);

const homepageSections = (theme, locale) => many(null, `
  SELECT s.key, s.sort, s.config, s.is_placeholder, COALESCE(t.content, te.content, '{}'::jsonb) AS content
    FROM homepage_sections s
    LEFT JOIN homepage_section_translations t ON t.section_id = s.id AND t.locale = $2
    LEFT JOIN homepage_section_translations te ON te.section_id = s.id AND te.locale = 'en'
   WHERE s.theme = $1 AND s.is_visible ORDER BY s.sort`, [theme, locale]);

/** Collections for the "New collections" tiles: holiday collections first while Christmas is on. */
const featuredCollections = (locale, { christmas, includePlaceholders, limit }) => many(null, `
  SELECT c.slug, COALESCE(t.name, te.name) AS name, m.url AS image_url, c.is_placeholder
    FROM collections c
    LEFT JOIN collection_translations t ON t.collection_id = c.id AND t.locale = $1
    LEFT JOIN collection_translations te ON te.collection_id = c.id AND te.locale = 'en'
    LEFT JOIN media m ON m.id = c.cover_media_id
   WHERE c.is_active AND ($2 OR NOT c.is_placeholder)
   ORDER BY CASE WHEN $3 AND c.is_holiday THEN 0 ELSE 1 END, c.sort, c.id
   LIMIT $4`, [locale, includePlaceholders, christmas, limit]);

/** Gift-wrapping designs shown on the Christmas homepage (06c). */
const wrapOptions = (locale, theme) => many(null, `
  SELECT g.key, COALESCE(t.name, te.name) AS name, COALESCE(t.description, te.description) AS description, g.price_amd, m.url AS image_url
    FROM gift_wrap_options g
    LEFT JOIN gift_wrap_option_translations t ON t.gift_wrap_option_id = g.id AND t.locale = $1
    LEFT JOIN gift_wrap_option_translations te ON te.gift_wrap_option_id = g.id AND te.locale = 'en'
    LEFT JOIN media m ON m.id = g.media_id
   WHERE g.is_active AND g.theme = $2 ORDER BY g.sort, g.id`, [locale, theme]);

module.exports = { pageBySlug, homepageSections, featuredCollections, wrapOptions };
