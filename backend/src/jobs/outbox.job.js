'use strict';
/** Sends due emails from email_outbox. SKIP LOCKED makes several workers safe; retries back off. */
const { withTransaction, many, q } = require('../database/db');
const mailer = require('../integrations/email/mailer');
const templates = require('../integrations/email/templates');
const logger = require('../config/logger');

async function run(batch = 20) {
  if (!mailer.isConfigured()) return 0; // stay pending until SMTP credentials exist
  const due = await withTransaction(async (c) => {
    const rows = await many(c, `SELECT * FROM email_outbox WHERE status IN ('pending','failed') AND next_attempt_at <= now() AND attempts < 8
                                 ORDER BY next_attempt_at LIMIT $1 FOR UPDATE SKIP LOCKED`, [batch]);
    for (const r of rows) await q(c, "UPDATE email_outbox SET status = 'sending', attempts = attempts + 1 WHERE id = $1", [r.id]);
    return rows;
  });
  let sent = 0;
  for (const r of due) {
    try {
      const m = await templates.render(r.template_key, r.locale, r.payload);
      await mailer.send({ to: r.to_email, ...m });
      // Gift-card codes exist only in this payload: scrub it once delivered.
      const scrub = r.template_key === 'gift_card_delivery' ? ", payload = payload - 'code'" : '';
      await q(null, `UPDATE email_outbox SET status = 'sent', sent_at = now()${scrub} WHERE id = $1`, [r.id]);
      if (r.template_key === 'gift_card_delivery' && r.payload.giftCardId) await q(null, 'UPDATE gift_cards SET sent_at = now() WHERE id = $1', [r.payload.giftCardId]);
      sent += 1;
    } catch (err) {
      logger.warn({ err: err.message, id: r.id, template: r.template_key }, 'email send failed');
      await q(null, "UPDATE email_outbox SET status = 'failed', next_attempt_at = now() + make_interval(mins => power(2, attempts)::int) WHERE id = $1", [r.id]);
    }
  }
  return sent;
}

module.exports = { run };
