'use strict';
/** Legal policies: public pages (no sign-in) and Admin → Legal (permissions legal.manage / legal.publish). */
const s = require('./legal.service');
const { createModuleRouter } = require('../../utils/route');

const publicApi = createModuleRouter('Legal', { mountPath: '/public/legal' });
const { z } = publicApi;
const keyP = z.object({ key: z.enum(s.KEYS) });

publicApi.get('/', { summary: 'Published legal policies (titles + versions) and the public business contact details' },
  async (req, res) => res.json({ policies: await s.publicList(req.locale), business: await s.publicProfile(req.locale) }));
publicApi.get('/policies/:key', { summary: 'Current published version of a policy in the request language', params: keyP },
  async (req, res) => { res.set('Cache-Control', 'no-cache'); res.json(await s.publicGet(req.params.key, req.locale)); });
publicApi.get('/policies/:key/versions/:version', { summary: 'An earlier published version (as accepted by customers)', params: keyP.extend({ version: z.coerce.number().int().positive() }) },
  async (req, res) => res.json(await s.publicGet(req.params.key, req.locale, req.params.version)));

const MANAGE = { permission: 'legal.manage' };
const PUBLISH = { permission: 'legal.publish' };
const localized = (max) => z.object({ hy: z.string().trim().max(max).optional(), ru: z.string().trim().max(max).optional(), en: z.string().trim().max(max).optional() }).strict();
const section = z.object({ title: z.string().max(300), body: z.string().max(20000) }).strict();
const langContent = z.object({ title: z.string().max(300), summary: z.string().max(2000).default(''), sections: z.array(section).max(60) }).strict();
const content = z.object({ hy: langContent, ru: langContent, en: langContent }).strict();
const conditions = z.object({
  returns_period_days: z.number().int().min(1).max(365).nullable(),
  refund_processing_days: z.number().int().min(1).max(90).nullable(),
  complaints_response_days: z.number().int().min(1).max(90).nullable(),
  returns_conditions: localized(4000), refund_cod_method: localized(1000), order_cancellation: localized(4000),
  delivery_area: localized(2000), delivery_timeframe: localized(2000), booking_payment: localized(1000), privacy_retention: localized(4000),
}).partial().strict();
const NETWORKS = ['instagram', 'facebook', 'tiktok', 'telegram', 'whatsapp', 'viber', 'youtube', 'linkedin', 'x', 'pinterest', 'website'];

function register(api) {
  api.get('/legal/policies', { summary: 'Legal policies: published version, draft and the information still missing', auth: MANAGE },
    async (req, res) => { await s.ensureDrafts(req.user.id); res.set('Cache-Control', 'no-store').json({ items: await s.adminList() }); });
  api.get('/legal/policies/:key', { summary: 'Policy editor data: draft (or published) content, rendered preview, version history', auth: MANAGE, params: keyP },
    async (req, res) => { await s.ensureDrafts(req.user.id); res.set('Cache-Control', 'no-store').json(await s.adminGet(req.params.key)); });
  api.get('/legal/policies/:key/versions/:version', { summary: 'A stored version (history)', auth: MANAGE, params: keyP.extend({ version: z.coerce.number().int().positive() }) },
    async (req, res) => res.json(await s.adminVersion(req.params.key, req.params.version)));
  api.put('/legal/policies/:key/draft', { summary: 'Save the draft (opens a new draft version when the policy is published)', auth: MANAGE, params: keyP,
    body: z.object({ content, changeNote: z.string().trim().max(500).optional() }), status: 200 },
  async (req, res) => res.json(await s.saveDraft(req.params.key, req.body.content, req.body.changeNote, req.user, req.ip)));
  api.delete('/legal/policies/:key/draft', { summary: 'Discard the draft (only when a published version exists)', auth: MANAGE, params: keyP, status: 200 },
    async (req, res) => res.json(await s.discardDraft(req.params.key, req.user, req.ip)));
  api.post('/legal/policies/:key/publish', { summary: 'Publish the draft. 409 LEGAL_INFO_MISSING lists the business details still to be filled', auth: PUBLISH, params: keyP,
    body: z.object({ changeNote: z.string().trim().max(500).optional() }).default({}), status: 200 },
  async (req, res) => res.json(await s.publish(req.params.key, req.body.changeNote, req.user, req.ip)));

  api.get('/legal/business-profile', { summary: 'Company, contact details and commercial conditions used by the policies', auth: MANAGE },
    async (_req, res) => res.set('Cache-Control', 'no-store').json(await s.profile()));
  api.patch('/legal/business-profile', { summary: 'Update company / contact details / conditions (published policies change only when republished)', auth: MANAGE,
    body: z.object({
      legal_name: localized(300), legal_address: localized(500), address: localized(500), working_hours: localized(300),
      tax_id: z.string().trim().regex(/^[0-9A-Za-z/-]{4,20}$/).nullable(), registration_number: z.string().trim().regex(/^[0-9A-Za-z./-]{3,40}$/).nullable(),
      phone: z.string().trim().regex(/^\+?[\d\s().-]{6,25}$/).nullable(), email: z.string().trim().toLowerCase().email().max(254).nullable(),
      social_links: z.array(z.object({ network: z.enum(NETWORKS), url: z.string().url().max(300).refine((u) => /^https:\/\//.test(u), 'https only') }).strict()).max(12),
      conditions,
      lab: z.object({ cancel_window_min: z.number().int().min(0).max(60 * 24 * 30).nullable(), visit_price_amd: z.number().int().min(0).max(10_000_000).nullable() }).strict(),
    }).partial().strict() },
  async (req, res) => res.json(await s.updateProfile(req.body, req.user, req.ip)));

  api.get('/legal/payment-brands', { summary: 'Payment-system logos (official assets uploaded to the media library)', auth: MANAGE },
    async (_req, res) => res.json({ items: await s.brandsAdmin() }));
  api.patch('/legal/payment-brands/:key', { summary: 'Set a logo image / visibility / order', auth: MANAGE, params: z.object({ key: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/) }),
    body: z.object({ media_id: z.number().int().positive().nullable(), is_visible: z.boolean(), sort: z.number().int().min(0).max(100) }).partial().strict() },
  async (req, res) => res.json(await s.updateBrand(req.params.key, req.body, req.user, req.ip)));

  api.get('/legal/readiness', { summary: 'Merchant approval checklist (policies, business details, logos, live gateway, placeholders)', auth: MANAGE },
    async (_req, res) => res.set('Cache-Control', 'no-store').json(await s.readiness()));
}

module.exports = { publicRouter: publicApi.router, register };
