'use strict';
const v = require('./account.validators');
const s = require('./account.service');
const sessions = require('../auth/session.service');
const { createModuleRouter } = require('../../utils/route');

const api = createModuleRouter('Account', { mountPath: '/account' });
const U = { auth: 'user' };

api.get('/dashboard', { ...U, summary: '70 Account dashboard' }, async (req, res) => res.json(await s.dashboard(req.user.id)));
api.get('/profile', { ...U, summary: '71 Personal info' }, async (req, res) => res.json(await s.profile(req.user.id)));
api.patch('/profile', { ...U, summary: 'Update personal info', body: v.profile }, async (req, res) => res.json(await s.updateProfile(req.user.id, req.body)));
api.patch('/settings', { ...U, summary: '80 Settings: notification toggles and language', body: v.settings }, async (req, res) => res.json(await s.updateSettings(req.user.id, req.body)));
api.patch('/password', { ...U, summary: '81 Change password (signs out other devices)', body: v.password, status: 204 },
  async (req, res) => { await s.changePassword(req.user.id, req.session.sid, req.body); res.status(204).end(); });
api.post('/delete', { ...U, summary: '80 "Delete account": anonymises the account (orders are kept)', body: v.deleteAccount, status: 204 },
  async (req, res) => { await s.deleteAccount(req.user.id, req.body.password); sessions.clearCookie(res); res.status(204).end(); });
api.get('/orders', { ...U, summary: '72 My orders', query: v.page }, async (req, res) => res.json(await s.orders(req.user.id, req.query)));
api.get('/orders/:number', { ...U, summary: '73 Order details with status timeline', params: v.orderParam }, async (req, res) => res.json(await s.orderDetail(req.user.id, req.params.number)));
api.get('/addresses', { ...U, summary: '78 Addresses' }, async (req, res) => res.json({ items: await s.addresses(req.user.id) }));
api.post('/addresses', { ...U, summary: 'Add address', body: v.address }, async (req, res) => res.status(201).json(await s.createAddress(req.user.id, req.body)));
api.patch('/addresses/:id', { ...U, summary: 'Edit address', params: v.idParam, body: v.addressPatch }, async (req, res) => res.json(await s.updateAddress(req.user.id, req.params.id, req.body)));
api.delete('/addresses/:id', { ...U, summary: 'Delete address', params: v.idParam, status: 204 }, async (req, res) => { await s.deleteAddress(req.user.id, req.params.id); res.status(204).end(); });
api.get('/gift-cards', { ...U, summary: '76 My gift cards and total balance' }, async (req, res) => res.json(await s.giftCards(req.user.id)));
api.post('/gift-cards', { ...U, summary: '76 Add a received gift card by code', body: v.claimGiftCard, status: 200 }, async (req, res) => res.json(await s.claimGiftCard(req.user.id, req.body.code)));
api.get('/bookings', { ...U, summary: '77 Booking history' }, async (req, res) => res.json({ items: await s.bookings(req.user.id) }));
api.get('/notifications', { ...U, summary: '79 Notifications' }, async (req, res) => res.json({ items: await s.notifications(req.user.id) }));
api.post('/notifications/:id/read', { ...U, summary: 'Mark notification read', params: v.idParam, status: 204 },
  async (req, res) => { await s.markNotificationRead(req.user.id, req.params.id); res.status(204).end(); });
api.get('/scent-passport', { ...U, summary: '75 My scent passport' }, async (req, res) => res.json(await require('../passports/passports.service').forUser(req.user.id, req.locale)));

module.exports = api.router;
