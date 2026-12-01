'use strict';
/** All API routes under /api/v1 (ADR-001 §1). One line per module; modules own their sub-paths. */
const { Router } = require('express');

const r = Router();
const settings = require('./modules/settings/settings.routes');

r.use('/auth', require('./modules/auth/auth.routes'));
r.use('/public', settings.publicRouter);
r.use('/public/legal', require('./modules/legal/legal.routes').publicRouter);
r.use('/', require('./modules/catalog/catalog.routes'));
r.use('/cart', require('./modules/cart/cart.routes'));
r.use('/checkout', require('./modules/checkout/checkout.routes'));
r.use('/payments', require('./modules/payments/payments.routes'));
r.use('/gift-cards', require('./modules/gift-cards/giftcards.routes'));
r.use('/wishlist', require('./modules/wishlist/wishlist.routes'));
r.use('/account', require('./modules/account/account.routes'));
r.use('/booking', require('./modules/bookings/bookings.routes'));
r.use('/lab-requests', require('./modules/lab/lab.routes'));
r.use('/content', require('./modules/cms/cms.routes'));

// Admin (every route inside requires a permission — Phase 2 §H)
r.use('/admin/settings', settings.adminRouter);
r.use('/admin', require('./modules/admin/admin.routes'));

module.exports = r;
