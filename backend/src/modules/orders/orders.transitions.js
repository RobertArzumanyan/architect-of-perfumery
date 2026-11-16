'use strict';
/**
 * Order status machine (Phase 2 §Q.2). The admin-allowed transitions come from business rule
 * `orders.admin_transitions` (decision D08, proposal default below) so the owner can change them
 * without a deploy. System transitions (payment callbacks, expiry job) are fixed in code.
 */
const rules = require('../../services/businessRules');

const PROPOSED_ADMIN_TRANSITIONS = {
  received: ['confirmed', 'shipped', 'cancelled'],
  confirmed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: ['refunded'],
  needs_attention: ['received', 'refunded', 'cancelled'],
};

async function adminAllowed(from) {
  const map = await rules.get('orders.admin_transitions', PROPOSED_ADMIN_TRANSITIONS);
  return map[from] || [];
}

/** Stock effect of a status change (Phase 2 §N). */
function stockEffect(from, to, paymentMethod) {
  if (to === 'cancelled') return 'release';                     // only releases what is still held
  if (paymentMethod === 'cod' && from === 'received' && (to === 'confirmed' || to === 'shipped')) return 'commit';
  return null;
}

module.exports = { adminAllowed, stockEffect, PROPOSED_ADMIN_TRANSITIONS };
