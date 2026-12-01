"""
Two separate database connections on purpose:

1. `app_engine` — the app's OWN database (query history, sessions, csv uploads).
   Read-write, ORM models live in db/models.py.

2. `target_engine` — the database the USER is asking questions about.
   This connection should use a READ-ONLY Postgres role (see seed/02_readonly_role.sql).
   We never write through this engine — only introspect schema and run
   validated SELECT queries via sql/executor.py.
"""

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base

from app.config import settings

# --- App's own database ---
# pool_pre_ping + pool_recycle: Neon pauses idle databases and drops idle connections,
# so a pooled connection may be dead by the time it's reused. This reconnects transparently.
app_engine = create_engine(settings.app_database_url, echo=False, pool_pre_ping=True, pool_recycle=300)
AppSessionLocal = sessionmaker(bind=app_engine, autoflush=False, autocommit=False)
Base = declarative_base()


def ensure_app_schema_is_current() -> None:
    """Lightweight migration for the app's own DB.

    `Base.metadata.create_all()` creates missing TABLES but never adds new
    COLUMNS to tables that already exist. If you already have an app DB
    from before new columns/tables were introduced, this function adds them
    so you don't have to delete your history. (Use Alembic once this grows.)
    """
    inspector = inspect(app_engine)

    # ── csv_uploads: created by the CSV feature; may not exist on older DBs ──
    # Note: Use TIMESTAMP instead of DATETIME so it works on both Postgres (Neon) and SQLite.
    if not inspector.has_table("csv_uploads"):
        with app_engine.begin() as conn:
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS csv_uploads (
                    id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    workspace_id TEXT,
                    filename TEXT NOT NULL,
                    table_name TEXT NOT NULL,
                    row_count INTEGER,
                    column_info TEXT,
                    sensitive_columns TEXT,
                    created_at TIMESTAMP
                )
            """))

    # ── workspace tables: also may not exist on older DBs ──
    if not inspector.has_table("workspaces"):
        with app_engine.begin() as conn:
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS workspaces (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    description TEXT,
                    owner_id TEXT NOT NULL,
                    restricted_tables TEXT,
                    restricted_columns TEXT,
                    created_at TIMESTAMP
                )
            """))

    if not inspector.has_table("workspace_members"):
        with app_engine.begin() as conn:
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS workspace_members (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    user_id TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'viewer',
                    joined_at TIMESTAMP
                )
            """))

    if not inspector.has_table("workspace_invites"):
        with app_engine.begin() as conn:
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS workspace_invites (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    token TEXT NOT NULL UNIQUE,
                    created_by TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'viewer',
                    expires_at TIMESTAMP,
                    used_by TEXT,
                    created_at TIMESTAMP
                )
            """))

    # ── query_history column migrations ──
    if not inspector.has_table("query_history"):
        return  # fresh DB — create_all() will build it with every column

    existing = {c["name"] for c in inspector.get_columns("query_history")}
    if "is_deleted" not in existing:
        with app_engine.begin() as conn:
            conn.execute(
                text("ALTER TABLE query_history ADD COLUMN is_deleted BOOLEAN NOT NULL DEFAULT FALSE")
            )
    if "workspace_id" not in existing:
        with app_engine.begin() as conn:
            conn.execute(
                text("ALTER TABLE query_history ADD COLUMN workspace_id TEXT")
            )

    # ── workspaces column migrations (for DBs that already had the table) ──
    if inspector.has_table("workspaces"):
        ws_cols = {c["name"] for c in inspector.get_columns("workspaces")}
        if "restricted_tables" not in ws_cols:
            with app_engine.begin() as conn:
                conn.execute(text("ALTER TABLE workspaces ADD COLUMN restricted_tables TEXT"))
        if "restricted_columns" not in ws_cols:
            with app_engine.begin() as conn:
                conn.execute(text("ALTER TABLE workspaces ADD COLUMN restricted_columns TEXT"))


def get_app_db():
    """FastAPI dependency — yields a session for the app's own tables."""
    db = AppSessionLocal()
    try:
        yield db
    finally:
        db.close()


# --- Target database (read-only) ---
# The statement timeout is applied per query (SET LOCAL in sql/executor.py) rather than as a
# connection option, because Neon's pooled connection string doesn't accept startup options.
target_engine = create_engine(settings.target_database_url, pool_pre_ping=True, pool_recycle=300)


# --- Write database (OPTIONAL, only used after the user clicks "Yes") ---
# Separate engine + separate DB role from the read path on purpose: the
# read-only role keeps making writes physically impossible for every normal
# query, and this one is only ever reached through routes_write.confirm.
write_engine = (
    create_engine(settings.write_database_url, pool_pre_ping=True, pool_recycle=300)
    if settings.write_database_url
    else None
)

_DIALECT_LABELS = {
    "postgresql": "PostgreSQL",
    "postgres": "PostgreSQL",
    "mysql": "MySQL",
    "mariadb": "MariaDB",
    "sqlite": "SQLite",
    "mssql": "SQL Server",
    "oracle": "Oracle",
    "cockroachdb": "CockroachDB",
    "duckdb": "DuckDB",
    "snowflake": "Snowflake",
    "redshift": "Redshift",
}


def detect_database_name(engine=None, tables_used=None) -> str:
    """Identify the connected SQL database engine dynamically (e.g. PostgreSQL, MySQL, SQLite)."""
    if engine is None:
        if tables_used and any(str(t).lower().startswith("csv_") for t in tables_used):
            engine = app_engine
        else:
            engine = target_engine
    driver = (getattr(getattr(engine, "url", None), "drivername", "") or "").lower()
    dialect = (getattr(getattr(engine, "dialect", None), "name", "") or "").lower()
    if "mariadb" in driver or dialect == "mariadb":
        return "MariaDB"
    base_dialect = dialect or driver.split("+")[0]
    return _DIALECT_LABELS.get(base_dialect, base_dialect.capitalize() if base_dialect else "SQL Database")
