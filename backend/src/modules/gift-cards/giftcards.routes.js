'use strict';
const service = require('./giftcards.service');
const { many } = require('../../database/db');
const settingsRepo = require('../settings/settings.repository');
const rules = require('../../services/businessRules');
const { createModuleRouter } = require('../../utils/route');

const api = createModuleRouter('Gift cards', { mountPath: '/gift-cards' });
const { z } = api;

api.get('/options', { summary: '22 Gift Card page: designs for the current theme, amount presets and custom-amount range' }, async (req, res) => {
  const s = await settingsRepo.get(null);
  const designs = await many(null, `
    SELECT d.id, d.key, d.theme, m.url AS image_url, COALESCE(t.name, te.name) AS name
      FROM gift_card_designs d LEFT JOIN media m ON m.id = d.media_id
      LEFT JOIN gift_card_design_translations t ON t.gift_card_design_id = d.id AND t.locale = $1
      LEFT JOIN gift_card_design_translations te ON te.gift_card_design_id = d.id AND te.locale = 'en'
     WHERE d.is_active AND (d.theme = 'any' OR (d.theme = 'christmas' AND $2)) ORDER BY d.sort, d.id`, [req.locale, s.christmas_mode]);
  const presets = await rules.get('giftcards.amount_presets', [10000, 25000, 50000, 100000]);
  res.json({
    designs, presets,
    custom: { min: await rules.get('giftcards.custom_amount_min', Math.min(...presets)), max: await rules.get('giftcards.custom_amount_max', Math.max(...presets)) },
  });
});
api.post('/check-balance', { summary: 'Gift card balance by code', body: z.object({ code: z.string().trim().min(8).max(40) }), status: 200 },
  async (req, res) => res.json(await service.checkBalance(req.body.code)));

module.exports = api.router;
