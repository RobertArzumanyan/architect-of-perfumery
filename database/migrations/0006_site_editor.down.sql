-- Reverts 0006. Published editor content is dropped with its tables; the website falls back to its built-in defaults.
DROP INDEX IF EXISTS media_created_idx;
ALTER TABLE media DROP COLUMN IF EXISTS original_name, DROP COLUMN IF EXISTS size_bytes, DROP COLUMN IF EXISTS folder;
ALTER TABLE site_settings DROP COLUMN IF EXISTS content_version;
DROP TABLE IF EXISTS site_editor_draft;
DROP TABLE IF EXISTS site_editor_revisions;
DELETE FROM permissions WHERE key = 'site_editor.manage';
