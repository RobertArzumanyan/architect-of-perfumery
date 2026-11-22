-- 0006: Visual Website Editor («Կայքի խմբագրիչ») — draft / publish / revision storage for site content overrides,
-- media-library metadata and the site_editor.manage permission.
--
-- The editor never rewrites application code or the existing CMS tables. It stores an *override document*
-- (texts per locale + theme, image replacements, element styles, design tokens) that the website applies on top of
-- its built-in defaults. Exactly one shared draft exists; every publish freezes the draft into an immutable revision.
-- Visitors only ever receive the latest revision (GET /public/site-content); the draft is admin-only.

INSERT INTO permissions (key) VALUES ('site_editor.manage') ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key = 'site_editor.manage' WHERE r.key = 'administrator'
ON CONFLICT DO NOTHING;

CREATE TABLE site_editor_revisions (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  document      JSONB NOT NULL,
  note          TEXT,
  restored_from BIGINT REFERENCES site_editor_revisions(id) ON DELETE SET NULL,
  published_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  published_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(document) = 'object')
);
CREATE INDEX site_editor_revisions_published_idx ON site_editor_revisions (published_at DESC);

CREATE TABLE site_editor_draft (
  id               SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),       -- one shared draft
  document         JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(document) = 'object'),
  version          INTEGER NOT NULL DEFAULT 1,                         -- optimistic concurrency for saves
  base_revision_id BIGINT REFERENCES site_editor_revisions(id) ON DELETE SET NULL,
  updated_by       BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO site_editor_draft (id) VALUES (1) ON CONFLICT DO NOTHING;

-- Bumped on every publish; clients learn about it through the existing cheap theme poll (/public/theme).
ALTER TABLE site_settings ADD COLUMN content_version INTEGER NOT NULL DEFAULT 1;

-- Media library metadata (uploads already exist; these columns only add organisation / information).
ALTER TABLE media
  ADD COLUMN folder        TEXT,
  ADD COLUMN size_bytes    INTEGER,
  ADD COLUMN original_name TEXT;
CREATE INDEX media_created_idx ON media (created_at DESC);
