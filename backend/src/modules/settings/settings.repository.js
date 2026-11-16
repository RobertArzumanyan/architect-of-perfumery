'use strict';
const { one, many, q } = require('../../database/db');

module.exports = {
  get: (client) => one(client, 'SELECT * FROM site_settings WHERE id = 1'),
  /** T10 (Phase 2 §M.2): single-row update + version bump. Caller writes audit + NOTIFY in the same tx. */
  setChristmasMode: (client, enabled, userId) => one(client,
    `UPDATE site_settings SET christmas_mode = $1, theme_version = theme_version + 1,
            christmas_mode_changed_at = now(), christmas_mode_changed_by = $2
      WHERE id = 1 RETURNING christmas_mode, theme_version`, [enabled, userId]),
  update: (client, patch) => {
    const cols = Object.keys(patch);
    if (!cols.length) return one(client, 'SELECT * FROM site_settings WHERE id = 1');
    const set = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
    return one(client, `UPDATE site_settings SET ${set} WHERE id = 1 RETURNING *`, cols.map((c) => patch[c]));
  },
  listRules: (client) => many(client, 'SELECT key, value, decision_id, description, approved, updated_at FROM business_rules ORDER BY decision_id, key'),
  updateRule: (client, key, value, approved, userId) => one(client,
    `UPDATE business_rules SET value = $2, approved = COALESCE($3, approved), updated_by = $4
      WHERE key = $1 RETURNING key, value, decision_id, approved`, [key, value, approved, userId]),
  notifyThemeChanged: (client, version) => q(client, 'SELECT pg_notify($1, $2)', ['theme_changed', String(version)]),
};
