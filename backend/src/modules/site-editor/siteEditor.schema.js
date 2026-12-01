'use strict';
/**
 * The site-editor override document and its validation. The document only ever contains *data*:
 * plain-text strings (rendered by React as text → never HTML), media URLs, and CSS values from a whitelist.
 * Nothing in it can become executable code, markup or arbitrary CSS.
 *
 *   {
 *     v: 1,
 *     text:   { "<locale>|<scope>|<key>": "plain text" },          scope = all | regular | christmas
 *     images: { "<scope>|<assetId>": { src?, alt_hy?, alt_en?, alt_ru? } },  assetId = stable asset name ("lab.jpg")
 *     styles: { "<scope>|<target>": { <prop>: <value> } },          target = text:<key> | img:<assetId> | section:<id>
 *     tokens: { regular: { "--c-primary": "#1f3d2f" }, christmas: {…}, all: {…} }
 *   }
 */
const { z } = require('zod');

const LOCALES = ['en', 'hy', 'ru'];
const SCOPES = ['all', 'regular', 'christmas'];
const KEY = /^[A-Za-z0-9_.@:\-]{1,160}$/;
const ASSET = /^[A-Za-z0-9_.\-/]{1,160}$/;
const MEDIA_URL = /^\/(uploads|assets)\/[A-Za-z0-9_.\-/]{1,200}$/;

/** CSS values: no declarations/blocks/markup/escapes/functions except whitelisted colour/size functions. */
const SAFE_CSS = /^[#A-Za-z0-9 .,%'"()\-+/]{1,160}$/;
const FORBIDDEN = /(url\s*\(|expression|javascript:|@import|\\|attr\s*\(|var\s*\(\s*--[^)]*\)\s*;)/i;
const cssValue = z.string().trim().min(1).max(160).refine((v) => SAFE_CSS.test(v) && !FORBIDDEN.test(v), { message: 'unsafe css value' });

/** Element style properties the editor exposes (camelCase → CSS property). */
const STYLE_PROPS = {
  color: 'color', fontFamily: 'font-family', fontSize: 'font-size', fontWeight: 'font-weight', textAlign: 'text-align',
  lineHeight: 'line-height', letterSpacing: 'letter-spacing', textTransform: 'text-transform', fontStyle: 'font-style',
  backgroundColor: 'background-color', borderColor: 'border-color', borderWidth: 'border-width', borderStyle: 'border-style',
  borderRadius: 'border-radius', boxShadow: 'box-shadow', padding: 'padding', margin: 'margin',
  objectFit: 'object-fit', objectPosition: 'object-position', width: 'width', height: 'height', opacity: 'opacity',
  hoverColor: null, hoverBackgroundColor: null, hoverBorderColor: null, // rendered as :hover rules
  backgroundImage: null, // a media URL, rendered as url("…") by the client from a validated path only
};
const styleObject = z.record(z.string(), z.string()).superRefine((o, ctx) => {
  for (const [k, v] of Object.entries(o)) {
    if (!(k in STYLE_PROPS)) ctx.addIssue({ code: 'custom', message: `unknown style property ${k}` });
    else if (k === 'backgroundImage') { if (!MEDIA_URL.test(v)) ctx.addIssue({ code: 'custom', message: 'backgroundImage must be a media URL' }); }
    else if (!cssValue.safeParse(v).success) ctx.addIssue({ code: 'custom', message: `unsafe value for ${k}` });
  }
});

const TOKEN = /^--[a-z0-9-]{1,40}$/;
const tokenSet = z.record(z.string(), z.string()).superRefine((o, ctx) => {
  for (const [k, v] of Object.entries(o)) {
    if (!TOKEN.test(k)) ctx.addIssue({ code: 'custom', message: `invalid token ${k}` });
    else if (!cssValue.safeParse(v).success) ctx.addIssue({ code: 'custom', message: `unsafe value for ${k}` });
  }
});

const textKey = (k) => { const [loc, scope, ...rest] = k.split('|'); return LOCALES.includes(loc) && SCOPES.includes(scope) && KEY.test(rest.join('|')); };
const scopedKey = (re) => (k) => { const i = k.indexOf('|'); return SCOPES.includes(k.slice(0, i)) && re.test(k.slice(i + 1)); };
const keyed = (check, value, what) => z.record(z.string(), value).superRefine((o, ctx) => {
  for (const k of Object.keys(o)) if (!check(k)) ctx.addIssue({ code: 'custom', message: `invalid ${what} key ${k}` });
});

const document = z.object({
  v: z.literal(1).default(1),
  text: keyed(textKey, z.string().max(5000), 'text').default({}),
  images: keyed(scopedKey(ASSET), z.object({
    src: z.string().regex(MEDIA_URL).optional(),
    alt_hy: z.string().max(300).optional(), alt_en: z.string().max(300).optional(), alt_ru: z.string().max(300).optional(),
  }).strict(), 'image').default({}),
  styles: keyed(scopedKey(/^(text|img|section):[A-Za-z0-9_.@:\-/]{1,160}$/), styleObject, 'style').default({}),
  tokens: z.object({ all: tokenSet.optional(), regular: tokenSet.optional(), christmas: tokenSet.optional() }).strict().default({}),
}).strict().superRefine((d, ctx) => {
  const n = Object.keys(d.text).length + Object.keys(d.images).length + Object.keys(d.styles).length;
  if (n > 20000) ctx.addIssue({ code: 'custom', message: 'document too large' });
});

const EMPTY = Object.freeze({ v: 1, text: {}, images: {}, styles: {}, tokens: {} });

/** The part of a published document a visitor needs for one locale (other locales are not sent). */
function publicView(doc, locale) {
  const d = { ...EMPTY, ...(doc || {}) };
  const text = { all: {}, regular: {}, christmas: {} };
  for (const [k, v] of Object.entries(d.text || {})) {
    const [loc, scope, ...rest] = k.split('|');
    if (loc === locale) text[scope][rest.join('|')] = v;
  }
  const images = {};
  for (const [k, v] of Object.entries(d.images || {})) {
    const alt = v[`alt_${locale}`];
    images[k] = { ...(v.src ? { src: v.src } : {}), ...(alt != null ? { alt } : {}) };
  }
  return { text, images, styles: d.styles || {}, tokens: d.tokens || {} };
}

/** Every media URL referenced by a document (media library "in use" check). */
function mediaUrls(doc) {
  const out = new Set();
  for (const v of Object.values((doc && doc.images) || {})) if (v.src) out.add(v.src);
  for (const v of Object.values((doc && doc.styles) || {})) if (v.backgroundImage) out.add(v.backgroundImage);
  return out;
}

module.exports = { document, EMPTY, publicView, mediaUrls, STYLE_PROPS, LOCALES, SCOPES, MEDIA_URL };
