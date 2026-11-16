'use strict';
/**
 * Transactional email rendering. Subjects/bodies come from notification_templates (A6, editable)
 * when present; otherwise from the built-in EN/HY defaults in locales/*.json (system copy, part of
 * the EN/HY review sheet D21). Values are HTML-escaped.
 */
const { one } = require('../../database/db');
const { translate } = require('../../utils/i18n');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `${Number(n || 0).toLocaleString('en-US').replace(/,/g, ' ')} ֏`;
const fill = (tpl, p) => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => esc(k === 'amount' || k === 'total' ? money(p[k]) : p[k]));

async function render(templateKey, locale, payload) {
  const db = await one(null, `SELECT x.subject, x.body FROM notification_templates t JOIN notification_template_translations x ON x.template_id = t.id
                               WHERE t.key = $1 AND t.channel = 'email' AND t.is_active AND x.locale = $2`, [templateKey, locale]);
  const subject = db?.subject || translate(locale, `email.${templateKey}.subject`, templateKey);
  const body = db?.body || translate(locale, `email.${templateKey}.body`, '');
  const text = fill(body, payload);
  const html = `<!doctype html><html lang="${locale}"><body style="font-family:Georgia,serif;color:#1f2a24;background:#f6f3ee;padding:32px">
    <div style="max-width:560px;margin:0 auto;background:#fff;padding:32px">
      <div style="letter-spacing:4px;font-size:12px;color:#7a6a4f">ARCHITECT OF PERFUMERY</div>
      <div style="white-space:pre-line;line-height:1.6;margin-top:24px;font-size:15px">${text}</div>
    </div></body></html>`;
  return { subject: fill(subject, payload), text, html };
}

module.exports = { render };
