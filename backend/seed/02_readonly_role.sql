-- READ-ONLY role. The backend runs every normal question as this user.
-- It is the real enforcement layer: the sqlglot validator is a first line of
-- defense, but this role makes a write physically impossible.
--
-- DEPLOYING (Neon): change the password below BEFORE running, and use the same
-- password in TARGET_DATABASE_URL. Safe to re-run.

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'readonly_user') THEN
        CREATE ROLE readonly_user WITH LOGIN PASSWORD 'readonly_password';
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO readonly_user;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly_user;

-- Tables created later by this admin user are read-only for the role too.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO readonly_user;
