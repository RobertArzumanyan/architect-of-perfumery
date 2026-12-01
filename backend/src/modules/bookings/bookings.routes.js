'use strict';
const s = require('./bookings.service');
const idempotency = require('../../middleware/idempotency');
const { createModuleRouter } = require('../../utils/route');

const api = createModuleRouter('Bookings', { mountPath: '/booking' });
const { z } = api;
const svcQ = z.object({ service: z.string().max(60).default('lab_visit') });

/** Names: letters (any script, incl. Armenian), spaces, apostrophes, dots and hyphens. */
const NAME = /^[\p{L}\p{M}][\p{L}\p{M}\s'’.-]*$/u;
/** Phone: optional +, digits and the usual separators; 8–15 digits in total (E.164 allows at most 15). */
const PHONE = /^\+?[\d\s().-]+$/;
const name = z.string().trim().min(1).max(100).regex(NAME, 'name');
const phone = z.string().trim().min(5).max(40).regex(PHONE, 'phone')
  .refine((v) => { const n = v.replace(/\D/g, '').length; return n >= 8 && n <= 15; }, { message: 'phone' });

api.get('/services', { summary: 'Bookable services' }, async (req, res) => res.json({ items: await s.services(req.locale) }));
api.get('/availability', { summary: '15/16 Month calendar: free / busy / unavailable days', query: svcQ.extend({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }) },
  async (req, res) => res.json(await s.availability(req.query.service, req.query.month)));
api.get('/slots', { summary: '17 Time slots of a day', query: svcQ.extend({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }) },
  async (req, res) => res.json(await s.slots(req.query.service, req.query.date)));
api.post('/bookings', {
  summary: 'Request a booking — stored as pending until an administrator confirms it (T8: transaction-safe capacity)',
  auth: 'optional', idempotent: true, middleware: idempotency('booking'),
  body: z.object({
    slotId: z.number().int().positive(), participants: z.number().int().min(1).max(20),
    firstName: name, lastName: name, phone,
    email: z.string().trim().toLowerCase().max(254).email(), notes: z.string().trim().max(1000).optional(),
    legal: z.object({ accept: z.boolean(), versions: z.record(z.coerce.number().int().positive()).default({}) }).strict().optional(),
  }),
}, async (req, res) => res.status(201).json(await s.create(req, req.body, req.get('idempotency-key'))));
const refP = z.object({ ref: z.string().regex(/^B\d{6}$/) });
const emailQ = z.object({ email: z.string().email().optional() });
api.get('/bookings/:ref', { summary: '18 Booking confirmation (guests pass ?email=)', auth: 'optional', params: refP, query: emailQ },
  async (req, res) => res.json((await s.byRef(req.params.ref, req, req.query.email)).view));
api.get('/bookings/:ref/ics', { summary: '18 "Add to calendar" (.ics)', auth: 'optional', params: refP, query: emailQ },
  async (req, res) => { const { view } = await s.byRef(req.params.ref, req, req.query.email); res.type('text/calendar').attachment(`${view.ref}.ics`).send(s.ics(view)); });
api.post('/bookings/:ref/cancel', { summary: 'Cancel a booking (T9)', auth: 'optional', params: refP, body: z.object({ email: z.string().email().optional() }), status: 200 },
  async (req, res) => res.json(await s.cancel(req.params.ref, req, req.body.email)));

module.exports = api.router;
