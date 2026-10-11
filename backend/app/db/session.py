"""
Two separate database connections on purpose:

1. `app_engine` — the app's OWN database (query history, sessions).
   Read-write, ORM models live in db/models.py.

2. `target_engine` — the database the USER is asking questions about.
   This connection should use a READ-ONLY Postgres role (see README.md).
   We never write through this engine — only introspect schema and run
   validated SELECT queries via sql/executor.py.
"""

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

from app.config import settings

# --- App's own database ---
app_engine = create_engine(settings.app_database_url, echo=False)
AppSessionLocal = sessionmaker(bind=app_engine, autoflush=False, autocommit=False)
Base = declarative_base()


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
