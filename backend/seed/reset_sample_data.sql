-- Restores the demo database to its original state (all 12 tables, original rows).
-- Use it after experimenting with deletes: the seed script (01_...) can't simply be
-- re-run because it CREATEs tables that already exist.
--
-- ⚠ THIS ERASES EVERYTHING in the `public` schema of the database you run it on.
--
-- Run it from the backend/ folder (paths below are relative to it), as an admin user:
--   psql -U postgres -d sample_db -f seed/reset_sample_data.sql
--
-- "role ... already exists" messages are expected and harmless. When it finishes,
-- restart the backend so it re-reads the schema.

DROP SCHEMA public CASCADE;
CREATE SCHEMA public;

\i seed/01_schema_and_seed_data.sql
\i seed/02_readonly_role.sql
\i seed/03_write_role.sql
