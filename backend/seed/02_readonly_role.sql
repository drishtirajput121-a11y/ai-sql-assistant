-- The backend should connect via THIS role, not the superuser/appuser
-- role used to seed data above. This is the real enforcement layer —
-- the sqlglot validator is a first line of defense, but this role makes
-- a write physically impossible regardless of what SQL reaches the DB.

CREATE ROLE readonly_user WITH LOGIN PASSWORD 'readonly_password';

GRANT CONNECT ON DATABASE sample_db TO readonly_user;
GRANT USAGE ON SCHEMA public TO readonly_user;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly_user;

-- Make sure any tables created AFTER this script runs are also read-only
-- for this role (relevant if you add tables later via migrations).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO readonly_user;
