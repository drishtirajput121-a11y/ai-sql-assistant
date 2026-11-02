-- OPTIONAL. Only needed if you want the assistant to run INSERT / UPDATE / DELETE
-- after the user clicks "Yes" on the confirmation card. Without it the app stays
-- strictly read-only (set WRITE_DATABASE_URL to enable writes).
--
-- This role can change ROWS, but cannot change structure: no CREATE, DROP,
-- ALTER, TRUNCATE or GRANT.
--
-- DEPLOYING (Neon): change the password below BEFORE running, and use the same
-- password in WRITE_DATABASE_URL. Safe to re-run.

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'writer_user') THEN
        CREATE ROLE writer_user WITH LOGIN PASSWORD 'writer_password';
    END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO writer_user;

-- SELECT is needed too: UPDATE/DELETE ... WHERE reads the rows it filters on.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO writer_user;

-- INSERTs into SERIAL columns need access to the sequences.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO writer_user;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO writer_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO writer_user;
