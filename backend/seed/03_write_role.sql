-- OPTIONAL. Only needed if you want the assistant to be able to run
-- INSERT / UPDATE / DELETE after the user clicks "Yes" on the warning.
--
-- This role can change ROWS, but cannot change structure: no CREATE, DROP,
-- ALTER, TRUNCATE or GRANT. (readonly_user from 02_readonly_role.sql is still
-- what every normal question runs as.)
--
-- Docker note: scripts in /docker-entrypoint-initdb.d only run when the
-- database volume is created. If your volume already exists, run this once:
--   docker compose exec postgres psql -U appuser -d sample_db -f /docker-entrypoint-initdb.d/03_write_role.sql
-- For a local Postgres:
--   psql -U <admin> -d sample_db -f backend/seed/03_write_role.sql

CREATE ROLE writer_user WITH LOGIN PASSWORD 'writer_password';

GRANT CONNECT ON DATABASE sample_db TO writer_user;
GRANT USAGE ON SCHEMA public TO writer_user;

-- SELECT is needed too: UPDATE/DELETE ... WHERE reads the rows it filters on.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO writer_user;

-- INSERTs into SERIAL columns need access to the sequences.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO writer_user;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO writer_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO writer_user;
