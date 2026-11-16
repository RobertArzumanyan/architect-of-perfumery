'use strict';
/** 14 Perfume Laboratory request form ("Ուղարկել հայտը"). Staff follow up manually unless D14 decides otherwise. */
const { one } = require('../../database/db');
const outbox = require('../../services/outbox');
const idempotency = require('../../middleware/idempotency');
const limits = require('../../middleware/rateLimit');
const { createModuleRouter } = require('../../utils/route');

const api = createModuleRouter('Laboratory', { mountPath: '/lab-requests' });
const { z } = api;

api.post('/', {
  summary: 'Submit a laboratory visit request (14)', auth: 'optional', idempotent: true, middleware: [limits.auth, idempotency('lab_request')],
  body: z.object({
    firstName: z.string().trim().min(1).max(100), lastName: z.string().trim().min(1).max(100),
    phone: z.string().trim().min(5).max(40), email: z.string().trim().toLowerCase().email(),
    preferredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), preferredTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    participants: z.number().int().min(1).max(20).default(1), notes: z.string().trim().max(2000).optional(),
  }),
}, async (req, res) => {
  const b = req.body;
  const row = await one(null, `INSERT INTO lab_requests (user_id, first_name, last_name, phone, email, preferred_date, preferred_time, participants, notes, locale)
                               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, status, created_at`,
  [req.user ? req.user.id : null, b.firstName, b.lastName, b.phone, b.email, b.preferredDate || null, b.preferredTime || null, b.participants, b.notes || null, req.locale]);
  await outbox.enqueue(null, { dedupeKey: `lab_request_received:${row.id}`, to: b.email, template: 'lab_request_received', locale: req.locale, payload: { firstName: b.firstName } });
  await one(null, "INSERT INTO admin_notifications (type, payload) VALUES ('lab_request', $1) RETURNING id", [{ labRequestId: row.id }]);
  res.status(201).json({ id: row.id, status: row.status });
});

module.exports = api.router;
