"""
Two separate database connections on purpose:

1. `app_engine` — the app's OWN database (query history, sessions).
   Read-write, ORM models live in db/models.py.

2. `target_engine` — the database the USER is asking questions about.
   This connection should use a READ-ONLY Postgres role (see README.md).
   We never write through this engine — only introspect schema and run
   validated SELECT queries via sql/executor.py.
"""

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base

from app.config import settings

# --- App's own database ---
app_engine = create_engine(settings.app_database_url, echo=False)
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


def get_app_db():
    """FastAPI dependency — yields a session for the app's own tables."""
    db = AppSessionLocal()
    try:
        yield db
    finally:
        db.close()


# --- Target database (read-only) ---
# pool_pre_ping avoids using a stale connection after the DB restarts.
target_engine = create_engine(
    settings.target_database_url,
    pool_pre_ping=True,
    # Postgres-specific: every connection from this engine gets a
    # statement timeout, as a second line of defense alongside the
    # timeout set per-query in sql/executor.py.
    connect_args={"options": f"-c statement_timeout={settings.query_timeout_seconds * 1000}"},
)


# --- Write database (OPTIONAL, only used after the user clicks "Yes") ---
# Separate engine + separate DB role from the read path on purpose: the
# read-only role keeps making writes physically impossible for every normal
# query, and this one is only ever reached through routes_write.confirm.
write_engine = (
    create_engine(
        settings.write_database_url,
        pool_pre_ping=True,
        connect_args={"options": f"-c statement_timeout={settings.query_timeout_seconds * 1000}"},
    )
    if settings.write_database_url
    else None
)
