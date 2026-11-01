"""
Only ever called with SQL that has already passed sql/validator.py.
Still applies its own defense-in-depth on top of that:
- Explicitly marks the transaction READ ONLY at the Postgres level,
  so even a validator bug can't result in a write actually landing
- Adds a LIMIT if the query doesn't already have one
- Relies on the statement_timeout set on the connection in db/session.py
"""

import time

import sqlglot
from sqlglot import exp
from sqlalchemy import text

from app.db.session import target_engine, write_engine
from app.config import settings


def _ensure_limit(sql: str) -> str:
    parsed = sqlglot.parse_one(sql, read="postgres")
    if isinstance(parsed, exp.Select) and not parsed.args.get("limit"):
        parsed = parsed.limit(settings.max_rows_returned)
    return parsed.sql(dialect="postgres")


def execute_query(sql: str) -> tuple[list[str], list[dict], float]:
    """Returns (column_names, rows_as_dicts, execution_time_ms)."""
    safe_sql = _ensure_limit(sql)

    start = time.perf_counter()
    with target_engine.connect() as conn:
        with conn.begin():
            # Belt-and-suspenders: even if a write somehow got past the
            # validator, Postgres itself will refuse to execute it here.
            conn.execute(text("SET TRANSACTION READ ONLY"))
            result = conn.execute(text(safe_sql))
            columns = list(result.keys())
            rows = [dict(zip(columns, row)) for row in result.fetchall()]
    elapsed_ms = (time.perf_counter() - start) * 1000

    return columns, rows, elapsed_ms


class WriteDisabledError(RuntimeError):
    """Raised when a confirmed write is attempted but WRITE_DATABASE_URL isn't set."""


def execute_write(sql: str) -> tuple[int, float]:
    """Runs ONE already-validated, user-confirmed INSERT/UPDATE/DELETE.

    Returns (rows_affected, execution_time_ms). Everything happens in a single
    transaction: if Postgres rejects any part (foreign-key violation, timeout,
    missing privilege...) nothing is changed.
    """
    if write_engine is None:
        raise WriteDisabledError("Write access is not configured on this server.")

    start = time.perf_counter()
    with write_engine.connect() as conn:
        with conn.begin():  # commits on success, rolls back on any exception
            result = conn.execute(text(sql))
            affected = max(result.rowcount, 0)
    return affected, (time.perf_counter() - start) * 1000
