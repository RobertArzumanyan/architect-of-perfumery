'use strict';
const cod = require('./cod.provider');
const idram = require('./idram.provider');
const card = require('./card.provider');

/** Provider for a checkout payment method. */
function forMethod(method) {
  if (method === 'cod') return cod;
  if (method === 'idram') return idram;
  if (method === 'card') return card;
  return null;
}

/** Is a payment method usable right now? (card: active admin-configured gateway; idram: admin or environment credentials) */
async function isAvailable(provider) {
  if (!provider) return false;
  if (provider.available) return (await provider.available()).available;
  return Boolean(await provider.isConfigured());
}

const forCallback = (provider) => ({ idram }[provider] || null);

module.exports = { forMethod, forCallback, isAvailable };
