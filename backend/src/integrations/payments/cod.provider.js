'use strict';
/** Cash on delivery (Figma 42: "Վճարում ստանալիս"). No external call; collected by the courier/at pickup. */
module.exports = {
  key: 'cod',
  isConfigured: () => true,
  async createPayment() { return { type: 'none' }; },
};
