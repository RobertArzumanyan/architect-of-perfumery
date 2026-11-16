'use strict';
/** 97 Customers, 98 Scent passports, A5 Users & roles (incl. invitations). */
const { one, many, q, withTransaction } = require('../../database/db');
const audit = require('../../services/audit');
const outbox = require('../../services/outbox');
const sessions = require('../auth/session.service');
const env = require('../../config/env');
const { E } = require('../../utils/errors');
const { sha256, randomToken } = require('../../utils/crypto');
const { listQuery, idParam, page, offset, z } = require('./admin.common');

function register(api) {
  // 97 Customers
  api.get('/customers', { summary: '97 Customers', auth: { permission: 'customers.view' }, query: listQuery }, async (req, res) => {
    const params = []; const where = ['NOT EXISTS (SELECT 1 FROM user_roles r WHERE r.user_id = u.id)', 'u.anonymized_at IS NULL'];
    if (req.query.q) { params.push(`%${req.query.q}%`); where.push(`(u.email ILIKE $${params.length} OR u.first_name || ' ' || u.last_name ILIKE $${params.length} OR u.phone ILIKE $${params.length})`); }
    const W = where.join(' AND ');
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM users u WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    const rows = await many(null, `SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.is_active, u.created_at, u.last_login_at,
        (SELECT COUNT(*)::int FROM orders o WHERE o.user_id = u.id AND o.payment_status = 'paid') AS orders,
        (SELECT COALESCE(SUM(total_amd),0)::bigint FROM orders o WHERE o.user_id = u.id AND o.payment_status = 'paid') AS spent
      FROM users u WHERE ${W} ORDER BY u.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json(page(rows, total.n, req.query));
  });
  api.get('/customers/:id', { summary: 'Customer detail', auth: { permission: 'customers.view' }, params: idParam }, async (req, res) => {
    const u = await one(null, 'SELECT id, email, first_name, last_name, phone, birth_date, preferred_locale, is_active, created_at, last_login_at, newsletter, holiday_offers FROM users WHERE id = $1', [req.params.id]);
    if (!u) throw E.notFound('CUSTOMER_NOT_FOUND');
    const [orders, addresses, bookings] = await Promise.all([
      many(null, 'SELECT order_number, status, total_amd, created_at FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [u.id]),
      many(null, 'SELECT * FROM addresses WHERE user_id = $1', [u.id]),
      many(null, 'SELECT b.ref, b.status, s.starts_at FROM bookings b JOIN booking_slots s ON s.id = b.slot_id WHERE b.user_id = $1 ORDER BY s.starts_at DESC', [u.id]),
    ]);
    res.json({ ...u, orders, addresses, bookings });
  });
  api.patch('/customers/:id', { summary: 'Activate / deactivate a customer (deactivation signs them out)', auth: { permission: 'customers.manage' }, params: idParam,
    body: z.object({ is_active: z.boolean() }) }, async (req, res) => {
    const u = await withTransaction(async (c) => {
      const r = await one(c, 'UPDATE users SET is_active = $2 WHERE id = $1 RETURNING id, is_active', [req.params.id, req.body.is_active]);
      if (!r) throw E.notFound('CUSTOMER_NOT_FOUND');
      if (!req.body.is_active) await sessions.destroyAllForUser(c, r.id);
      await audit.log(c, { actorId: req.user.id, action: 'customer.status', entity: 'users', entityId: r.id, diff: req.body, ip: req.ip });
      return r;
    });
    res.json(u);
  });

  // 98 Scent passports
  const SP = { permission: 'passports.manage' };
  api.get('/scent-passports', { summary: '98 Scent passports', auth: SP, query: listQuery }, async (req, res) => {
    const params = []; let W = 'true';
    if (req.query.q) { params.push(`%${req.query.q}%`); W = `(sp.passport_number ILIKE $1 OR u.email ILIKE $1 OR u.first_name || ' ' || u.last_name ILIKE $1)`; }
    const total = await one(null, `SELECT COUNT(*)::int AS n FROM scent_passports sp JOIN users u ON u.id = sp.user_id WHERE ${W}`, params);
    params.push(req.query.page_size, offset(req.query));
    const rows = await many(null, `SELECT sp.id, sp.passport_number, sp.registered_at, sp.scent_signature, u.id AS user_id, u.email, u.first_name, u.last_name
       FROM scent_passports sp JOIN users u ON u.id = sp.user_id WHERE ${W} ORDER BY sp.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
    res.json(page(rows, total.n, req.query));
  });
  api.post('/scent-passports', { summary: 'Create a passport for a customer (creation policy: D15)', auth: SP,
    body: z.object({ userId: z.number().int().positive(), scentSignature: z.string().max(200).optional(), noteIds: z.array(z.number().int().positive()).optional() }) }, async (req, res) => {
    const sp = await withTransaction(async (c) => {
      const r = await one(c, 'INSERT INTO scent_passports (user_id, scent_signature) VALUES ($1,$2) RETURNING *', [req.body.userId, req.body.scentSignature || null]);
      for (const n of req.body.noteIds || []) await q(c, 'INSERT INTO scent_passport_notes VALUES ($1,$2)', [r.id, n]);
      await audit.log(c, { actorId: req.user.id, action: 'passport.create', entity: 'scent_passports', entityId: r.id, diff: req.body, ip: req.ip });
      return r;
    });
    res.status(201).json(sp);
  });
  api.patch('/scent-passports/:id', { summary: 'Edit passport signature / preferred notes', auth: SP, params: idParam,
    body: z.object({ scentSignature: z.string().max(200).nullable().optional(), noteIds: z.array(z.number().int().positive()).optional() }) }, async (req, res) => {
    await withTransaction(async (c) => {
      if ('scentSignature' in req.body) await q(c, 'UPDATE scent_passports SET scent_signature = $2 WHERE id = $1', [req.params.id, req.body.scentSignature]);
      if (req.body.noteIds) { await q(c, 'DELETE FROM scent_passport_notes WHERE passport_id = $1', [req.params.id]); for (const n of req.body.noteIds) await q(c, 'INSERT INTO scent_passport_notes VALUES ($1,$2)', [req.params.id, n]); }
      await audit.log(c, { actorId: req.user.id, action: 'passport.update', entity: 'scent_passports', entityId: req.params.id, diff: req.body, ip: req.ip });
    });
    res.json(await one(null, 'SELECT * FROM scent_passports WHERE id = $1', [req.params.id]));
  });
  api.post('/scent-passports/:id/entries', { summary: 'Add a history entry (visit / purchase / custom scent)', auth: SP, params: idParam,
    body: z.object({ type: z.enum(['visit', 'purchase', 'custom_scent']), title: z.string().min(1).max(200), occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      customScent: z.object({ name: z.string().min(1).max(120), formula: z.record(z.any()).default({}) }).optional() }) }, async (req, res) => {
    const e = await withTransaction(async (c) => {
      let csId = null;
      if (req.body.customScent) csId = (await one(c, 'INSERT INTO custom_scents (passport_id, name, formula) VALUES ($1,$2,$3) RETURNING id', [req.params.id, req.body.customScent.name, req.body.customScent.formula])).id;
      return one(c, 'INSERT INTO scent_passport_entries (passport_id, type, title, custom_scent_id, occurred_at) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [req.params.id, req.body.type, req.body.title, csId, req.body.occurredAt]);
    });
    res.status(201).json(e);
  });

  // A5 Users & roles
  const UR = { permission: 'users.manage' };
  api.get('/users', { summary: 'A5 Admin users and their roles', auth: UR, query: listQuery }, async (req, res) => {
    const rows = await many(null, `SELECT u.id, u.email, u.first_name, u.last_name, u.is_active, u.last_login_at,
        array_agg(r.key ORDER BY r.key) AS roles FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
       GROUP BY u.id ORDER BY u.id LIMIT $1 OFFSET $2`, [req.query.page_size, offset(req.query)]);
    const total = await one(null, 'SELECT COUNT(DISTINCT user_id)::int AS n FROM user_roles');
    res.json(page(rows, total.n, req.query));
  });
  api.get('/roles', { summary: 'Roles with their permissions', auth: UR }, async (_req, res) => {
    res.json({
      roles: await many(null, `SELECT r.id, r.key, r.name, r.is_system, COALESCE(array_agg(p.key ORDER BY p.key) FILTER (WHERE p.key IS NOT NULL), '{}') AS permissions
                                 FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id LEFT JOIN permissions p ON p.id = rp.permission_id GROUP BY r.id ORDER BY r.id`),
      permissions: (await many(null, 'SELECT key FROM permissions ORDER BY key')).map((p) => p.key),
    });
  });
  api.put('/roles/:id/permissions', { summary: 'Set the permissions of a role (D23)', auth: UR, params: idParam, body: z.object({ permissions: z.array(z.string()) }) }, async (req, res) => {
    await withTransaction(async (c) => {
      const role = await one(c, 'SELECT * FROM roles WHERE id = $1', [req.params.id]);
      if (!role) throw E.notFound('ROLE_NOT_FOUND');
      if (role.key === 'administrator' && !req.body.permissions.includes('users.manage')) throw E.conflict('CANNOT_LOCK_OUT_ADMINISTRATORS');
      await q(c, 'DELETE FROM role_permissions WHERE role_id = $1', [role.id]);
      await q(c, 'INSERT INTO role_permissions (role_id, permission_id) SELECT $1, id FROM permissions WHERE key = ANY($2)', [role.id, req.body.permissions]);
      await audit.log(c, { actorId: req.user.id, action: 'role.permissions', entity: 'roles', entityId: role.id, diff: req.body, ip: req.ip });
    });
    res.status(204).end();
  });
  api.post('/users/invite', { summary: 'A5 "Invite": email an invitation link with a role', auth: UR,
    body: z.object({ email: z.string().trim().toLowerCase().email(), roleId: z.number().int().positive() }) }, async (req, res) => {
    const token = randomToken(32);
    await withTransaction(async (c) => {
      await q(c, 'DELETE FROM admin_invitations WHERE email = $1 AND accepted_at IS NULL', [req.body.email]);
      await q(c, "INSERT INTO admin_invitations (email, role_id, invited_by, token_hash, expires_at) VALUES ($1,$2,$3,$4, now() + interval '7 days')",
        [req.body.email, req.body.roleId, req.user.id, sha256(token)]);
      await outbox.enqueue(c, { dedupeKey: `admin_invite:${sha256(token)}`, to: req.body.email, template: 'admin_invite', locale: req.locale,
        payload: { url: `${env.PUBLIC_WEB_URL}/admin/accept-invite/${token}` } });
      await audit.log(c, { actorId: req.user.id, action: 'user.invite', entity: 'admin_invitations', diff: { email: req.body.email, roleId: req.body.roleId }, ip: req.ip });
    });
    res.status(201).json({ ok: true });
  });
  api.put('/users/:id/roles', { summary: 'Set roles of an admin user (empty = remove admin access)', auth: UR, params: idParam,
    body: z.object({ roleIds: z.array(z.number().int().positive()) }) }, async (req, res) => {
    await withTransaction(async (c) => {
      if (req.params.id === req.user.id) throw E.conflict('CANNOT_CHANGE_OWN_ROLES');
      await q(c, 'DELETE FROM user_roles WHERE user_id = $1', [req.params.id]);
      for (const r of req.body.roleIds) await q(c, 'INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)', [req.params.id, r]);
      const admins = await one(c, "SELECT COUNT(*)::int AS n FROM user_roles ur JOIN roles r ON r.id = ur.role_id JOIN users u ON u.id = ur.user_id WHERE r.key = 'administrator' AND u.is_active");
      if (admins.n === 0) throw E.conflict('LAST_ADMINISTRATOR');
      await sessions.destroyAllForUser(c, req.params.id); // permissions take effect immediately
      await audit.log(c, { actorId: req.user.id, action: 'user.roles', entity: 'users', entityId: req.params.id, diff: req.body, ip: req.ip });
    });
    res.status(204).end();
  });
}

module.exports = { register };
