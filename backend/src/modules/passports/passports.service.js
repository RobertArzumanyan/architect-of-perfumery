'use strict';
/** Scent passport (21 explainer, 75 account view, 98 admin). Creation policy is decision D15. */
const { one, many } = require('../../database/db');

async function forUser(userId, locale) {
  const p = await one(null, `SELECT sp.*, m.url AS photo_url FROM scent_passports sp LEFT JOIN media m ON m.id = sp.photo_media_id WHERE sp.user_id = $1`, [userId]);
  if (!p) return { passport: null };
  const [notes, entries, scents] = await Promise.all([
    many(null, `SELECT n.key, COALESCE(t.name, te.name) AS name FROM scent_passport_notes x JOIN notes n ON n.id = x.note_id
                  LEFT JOIN note_translations t ON t.note_id = n.id AND t.locale = $2 LEFT JOIN note_translations te ON te.note_id = n.id AND te.locale = 'en'
                 WHERE x.passport_id = $1`, [p.id, locale]),
    many(null, 'SELECT type, title, occurred_at FROM scent_passport_entries WHERE passport_id = $1 ORDER BY occurred_at DESC', [p.id]),
    many(null, 'SELECT id, name, created_at FROM custom_scents WHERE passport_id = $1 ORDER BY created_at', [p.id]),
  ]);
  const purchased = await many(null, `SELECT DISTINCT ON (oi.variant_id) oi.name_snapshot AS name, oi.volume_ml, o.created_at
                                        FROM orders o JOIN order_items oi ON oi.order_id = o.id
                                       WHERE o.user_id = $1 AND o.payment_status = 'paid' AND oi.item_type = 'product' AND NOT oi.is_promo_gift
                                       ORDER BY oi.variant_id, o.created_at DESC`, [userId]);
  return { passport: { number: p.passport_number, photoUrl: p.photo_url, signature: p.scent_signature, registeredAt: p.registered_at,
    preferredNotes: notes, history: entries, customScents: scents, purchased } };
}

module.exports = { forUser };
