'use strict';
/** Customer account (Figma 70–83). Every query is scoped to req.user.id. */
const { one, many, q, withTransaction } = require('../../database/db');
const ordersRepo = require('../orders/orders.repository');
const sessions = require('../auth/session.service');
const password = require('../auth/password');
const { E } = require('../../utils/errors');
const { sha256, normalizeGiftCode } = require('../../utils/crypto');

const PROFILE_COLS = 'id, email, first_name, last_name, phone, birth_date, preferred_locale, notify_email, notify_sms, newsletter, holiday_offers, created_at';
const presentProfile = (u) => ({
  id: u.id, email: u.email, firstName: u.first_name, lastName: u.last_name, phone: u.phone,
  birthDate: u.birth_date ? new Date(u.birth_date).toISOString().slice(0, 10) : null,
  locale: u.preferred_locale,
  settings: { notifyEmail: u.notify_email, notifySms: u.notify_sms, newsletter: u.newsletter, holidayOffers: u.holiday_offers },
});

async function dashboard(userId) {
  const [orders, last, giftBalance, nextBooking, passport] = await Promise.all([
    one(null, "SELECT COUNT(*)::int AS n FROM orders WHERE user_id = $1 AND status <> 'pending_payment'", [userId]),
    one(null, "SELECT order_number, created_at, total_amd, status FROM orders WHERE user_id = $1 AND status <> 'pending_payment' ORDER BY created_at DESC LIMIT 1", [userId]),
    one(null, "SELECT COALESCE(SUM(balance_amd),0)::int AS total FROM gift_cards WHERE recipient_user_id = $1 AND status = 'active'", [userId]),
    one(null, `SELECT b.ref, s.starts_at FROM bookings b JOIN booking_slots s ON s.id = b.slot_id
                WHERE b.user_id = $1 AND b.status IN ('pending','held','confirmed') AND s.starts_at > now() ORDER BY s.starts_at LIMIT 1`, [userId]),
    one(null, 'SELECT passport_number FROM scent_passports WHERE user_id = $1', [userId]),
  ]);
  return {
    orderCount: orders.n, giftCardBalance: giftBalance.total,
    nextBooking: nextBooking ? { ref: nextBooking.ref, startsAt: nextBooking.starts_at } : null,
    passportNumber: passport ? passport.passport_number : null,
    lastOrder: last ? { number: last.order_number, createdAt: last.created_at, total: last.total_amd, status: last.status } : null,
  };
}

async function orders(userId, { page, page_size: size }) {
  const total = await one(null, "SELECT COUNT(*)::int AS n FROM orders WHERE user_id = $1 AND status <> 'pending_payment'", [userId]);
  const rows = await many(null, `SELECT order_number, created_at, total_amd, status, payment_status FROM orders
                                  WHERE user_id = $1 AND status <> 'pending_payment' ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
  [userId, size, (page - 1) * size]);
  return { items: rows.map((o) => ({ number: o.order_number, createdAt: o.created_at, total: o.total_amd, status: o.status, paymentStatus: o.payment_status })), total: total.n, page, pageSize: size };
}

async function orderDetail(userId, number) {
  const o = await ordersRepo.byNumber(null, number);
  if (!o || o.user_id !== userId) throw E.notFound('ORDER_NOT_FOUND');
  const [items, history] = await Promise.all([ordersRepo.items(null, o.id), ordersRepo.statusHistory(null, o.id)]);
  return {
    number: o.order_number, createdAt: o.created_at, status: o.status, paymentStatus: o.payment_status, paymentMethod: o.payment_method,
    deliveryAddress: o.delivery_address,
    totals: { subtotal: o.subtotal_amd, promoGiftDiscount: o.promo_gift_discount_amd, promoCodeDiscount: o.promo_code_discount_amd,
      giftWrap: o.gift_wrap_amd, delivery: o.delivery_amd, giftCardApplied: o.gift_card_applied_amd, total: o.total_amd },
    items: items.map((i) => ({
      type: i.item_type, name: i.name_snapshot, volumeMl: i.volume_ml, quantity: i.quantity, unitPrice: i.unit_price_amd,
      discount: i.discount_amd, lineTotal: i.line_total_amd, isPromoGift: i.is_promo_gift, imageUrl: i.image_url,
      giftCard: i.item_type === 'gift_card' ? { amount: i.gift_card_amount, recipientName: i.recipient_name, sendAt: i.send_at } : undefined,
    })),
    history,
  };
}

async function deleteAccount(userId, pw) {
  const u = await one(null, 'SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!(await password.verify(pw, u.password_hash))) throw E.unauthorized('INVALID_CREDENTIALS');
  // Anonymise (Phase 2 §L): business records keep their rows; personal-only data is removed.
  await withTransaction(async (c) => {
    await q(c, `UPDATE users SET email = 'deleted+' || id || '@invalid', first_name = '', last_name = '', phone = NULL, birth_date = NULL,
                  password_hash = '!', is_active = false, anonymized_at = now(), newsletter = false, holiday_offers = false WHERE id = $1`, [userId]);
    for (const t of ['addresses', 'wishlist_items', 'notifications', 'carts', 'scent_passports']) await q(c, `DELETE FROM ${t} WHERE user_id = $1`, [userId]);
    await sessions.destroyAllForUser(c, userId);
  });
}

module.exports = {
  presentProfile, dashboard, orders, orderDetail, deleteAccount,
  async profile(userId) { return presentProfile(await one(null, `SELECT ${PROFILE_COLS} FROM users WHERE id = $1`, [userId])); },
  async updateProfile(userId, b) {
    const u = await one(null, `UPDATE users SET first_name = COALESCE($2, first_name), last_name = COALESCE($3, last_name),
        phone = CASE WHEN $4::boolean THEN $5 ELSE phone END, birth_date = CASE WHEN $6::boolean THEN $7::date ELSE birth_date END
      WHERE id = $1 RETURNING ${PROFILE_COLS}`,
    [userId, b.firstName ?? null, b.lastName ?? null, 'phone' in b, b.phone ?? null, 'birthDate' in b, b.birthDate ?? null]);
    return presentProfile(u);
  },
  async updateSettings(userId, b) {
    const u = await one(null, `UPDATE users SET notify_email = COALESCE($2, notify_email), notify_sms = COALESCE($3, notify_sms),
        newsletter = COALESCE($4, newsletter), holiday_offers = COALESCE($5, holiday_offers), preferred_locale = COALESCE($6, preferred_locale)
      WHERE id = $1 RETURNING ${PROFILE_COLS}`, [userId, b.notifyEmail ?? null, b.notifySms ?? null, b.newsletter ?? null, b.holidayOffers ?? null, b.locale ?? null]);
    return presentProfile(u);
  },
  async changePassword(userId, sid, { currentPassword, newPassword }) {
    const u = await one(null, 'SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (!(await password.verify(currentPassword, u.password_hash))) throw E.badRequest('CURRENT_PASSWORD_INCORRECT');
    await password.assertPolicy(newPassword);
    const hash = await password.hash(newPassword);
    await withTransaction(async (c) => {
      await q(c, 'UPDATE users SET password_hash = $2 WHERE id = $1', [userId, hash]);
      await sessions.destroyAllForUser(c, userId, sid); // other devices are signed out
    });
  },
  addresses: (userId) => many(null, 'SELECT id, label, first_name, last_name, phone, city, address_line, is_default FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id', [userId]),
  async createAddress(userId, a) {
    return withTransaction(async (c) => {
      const count = await one(c, 'SELECT COUNT(*)::int AS n FROM addresses WHERE user_id = $1', [userId]);
      const makeDefault = a.isDefault || count.n === 0;
      if (makeDefault) await q(c, 'UPDATE addresses SET is_default = false WHERE user_id = $1', [userId]);
      return one(c, `INSERT INTO addresses (user_id, label, first_name, last_name, phone, city, address_line, is_default)
                     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [userId, a.label || null, a.firstName, a.lastName, a.phone, a.city, a.addressLine, makeDefault]);
    });
  },
  async updateAddress(userId, id, a) {
    return withTransaction(async (c) => {
      if (a.isDefault) await q(c, 'UPDATE addresses SET is_default = false WHERE user_id = $1 AND id <> $2', [userId, id]);
      const row = await one(c, `UPDATE addresses SET label = COALESCE($3,label), first_name = COALESCE($4,first_name), last_name = COALESCE($5,last_name),
          phone = COALESCE($6,phone), city = COALESCE($7,city), address_line = COALESCE($8,address_line), is_default = COALESCE($9,is_default)
        WHERE id = $2 AND user_id = $1 RETURNING *`, [userId, id, a.label ?? null, a.firstName ?? null, a.lastName ?? null, a.phone ?? null, a.city ?? null, a.addressLine ?? null, a.isDefault ?? null]);
      if (!row) throw E.notFound('ADDRESS_NOT_FOUND');
      return row;
    });
  },
  async deleteAddress(userId, id) {
    const row = await one(null, 'DELETE FROM addresses WHERE id = $2 AND user_id = $1 RETURNING is_default', [userId, id]);
    if (!row) throw E.notFound('ADDRESS_NOT_FOUND');
    if (row.is_default) await q(null, 'UPDATE addresses SET is_default = true WHERE id = (SELECT id FROM addresses WHERE user_id = $1 ORDER BY id LIMIT 1)', [userId]);
  },
  async giftCards(userId) {
    const items = await many(null, `SELECT id, code_last4, initial_amd, balance_amd, status, expires_at, created_at FROM gift_cards
                                     WHERE recipient_user_id = $1 ORDER BY created_at DESC`, [userId]);
    return { totalBalance: items.filter((g) => g.status === 'active').reduce((s, g) => s + g.balance_amd, 0), items };
  },
  /** 76 "Add card code": attach a received gift card to this account (first claim wins). */
  async claimGiftCard(userId, code) {
    const row = await one(null, `UPDATE gift_cards SET recipient_user_id = $2 WHERE code_hash = $1 AND (recipient_user_id IS NULL OR recipient_user_id = $2)
                                 RETURNING id, code_last4, balance_amd, status`, [sha256(normalizeGiftCode(code)), userId]);
    if (!row) throw E.badRequest('GIFT_CARD_INVALID');
    return row;
  },
  bookings: (userId) => many(null, `
    SELECT b.ref, b.status, b.participants, s.starts_at, s.ends_at, sv.key AS service_key
      FROM bookings b JOIN booking_slots s ON s.id = b.slot_id JOIN booking_services sv ON sv.id = s.service_id
     WHERE b.user_id = $1 ORDER BY s.starts_at DESC`, [userId]),
  notifications: (userId) => many(null, 'SELECT id, type, payload, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [userId]),
  async markNotificationRead(userId, id) {
    const r = await one(null, 'UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $2 AND user_id = $1 RETURNING id', [userId, id]);
    if (!r) throw E.notFound('NOTIFICATION_NOT_FOUND');
  },
};
