-- Reverts 0001 completely. Destructive: allowed only outside production (see docs/database/MIGRATIONS.md).
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
GRANT ALL ON SCHEMA public TO public;
