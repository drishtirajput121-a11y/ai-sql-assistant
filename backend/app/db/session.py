"""
Two separate database connections on purpose:

1. `app_engine` — the app's OWN database (query history, sessions).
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
    COLUMNS to tables that already exist. If you already have an app_data.db
    from before the `is_deleted` column was introduced, add it here instead of
    forcing you to delete your history. (Use Alembic once this grows.)
    """
    inspector = inspect(app_engine)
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
