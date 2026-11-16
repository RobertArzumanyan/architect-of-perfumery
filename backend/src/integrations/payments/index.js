'use strict';
const cod = require('./cod.provider');
const idram = require('./idram.provider');
const card = require('./card.provider');
const sandbox = require('./sandbox.provider');

/** Provider for a checkout payment method. The sandbox stands in for the card gateway only in dev/test. */
function forMethod(method) {
  if (method === 'cod') return cod;
  if (method === 'idram') return idram;
  if (method === 'card') return card.isConfigured() ? card : sandbox;
  return null;
}
const forCallback = (provider) => ({ idram, card_gateway: card.isConfigured() ? card : sandbox }[provider] || null);

module.exports = { forMethod, forCallback, sandbox };
