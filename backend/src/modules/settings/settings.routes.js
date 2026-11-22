'use strict';
const service = require('./settings.service');
const themeCache = require('./theme.cache');
const { createModuleRouter } = require('../../utils/route');

const publicApi = createModuleRouter('Settings', { mountPath: '/public' });
const { z } = publicApi;

publicApi.get('/bootstrap', { summary: 'Theme, locales, active promotion, delivery methods and gift-wrap options (first call of every client)' },
  async (req, res) => res.json(await service.bootstrap(req.locale)));
publicApi.get('/theme', { summary: 'Cheap theme poll: { theme, version, contentVersion } (Phase 2 §E.3; contentVersion = website-editor publishes)', response: z.object({ theme: z.enum(['regular', 'christmas']), version: z.number(), contentVersion: z.number() }) },
  async (_req, res) => { const s = await themeCache.current(); res.set('Cache-Control', 'no-store'); res.json({ theme: s.theme, version: s.version, contentVersion: s.contentVersion }); });
publicApi.get('/site-content', { summary: 'Published website-editor overrides for the request locale (never drafts)' }, async (req, res) => {
  const c = await require('../site-editor/siteEditor.service').publicContent(req.locale);
  const etag = `"sc-${c.version}-${req.locale}"`;
  res.set('Cache-Control', 'no-cache'); res.set('ETag', etag); res.set('Vary', 'X-Locale');
  if (req.get('if-none-match') === etag) return res.status(304).end();
  res.json(c);
});

const adminApi = createModuleRouter('Admin · Settings', { mountPath: '/admin/settings' });
const SettingsPatch = z.object({
  store_name: z.string().min(1).max(120).optional(),
  contact_email: z.string().email().nullable().optional(),
  launch_mode: z.boolean().optional(),
  holiday_countdown_at: z.string().datetime({ offset: true }).nullable().optional(),
  reservation_ttl_minutes: z.number().int().min(5).max(1440).optional(),
});

adminApi.get('/', { summary: 'A7 Settings', auth: { permission: 'settings.manage' } }, async (_req, res) => res.json(await service.get()));
adminApi.patch('/', { summary: 'Update A7 settings', auth: { permission: 'settings.manage' }, body: SettingsPatch },
  async (req, res) => res.json(await service.update(req.body, req.user, req.ip)));
adminApi.put('/christmas-mode', {
  summary: 'Global Christmas Mode switch (admin top bar + A7). Applies to every visitor.',
  auth: { permission: 'theme.toggle' }, body: z.object({ enabled: z.boolean() }), status: 200,
}, async (req, res) => res.json(await service.setChristmasMode(req.body.enabled, req.user, req.ip)));
adminApi.get('/business-rules', { summary: 'Open business decisions D01–D35 and their current values', auth: { permission: 'settings.manage' } },
  async (_req, res) => res.json({ items: await service.listRules() }));
adminApi.patch('/business-rules/:key', {
  summary: 'Change / approve a business rule', auth: { permission: 'settings.manage' },
  params: z.object({ key: z.string().max(100) }), body: z.object({ value: z.any(), approved: z.boolean().optional() }),
}, async (req, res) => res.json(await service.updateRule(req.params.key, req.body.value, req.body.approved, req.user, req.ip)));

module.exports = { publicRouter: publicApi.router, adminRouter: adminApi.router };
