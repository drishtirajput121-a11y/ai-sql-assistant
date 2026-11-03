"""
Only ever called with SQL that has already passed sql/validator.py or write_validator.py.
Still applies its own defense-in-depth on top of that:
- Explicitly marks the transaction READ ONLY at the Postgres level,
  so even a validator bug can't result in a write actually landing
- Adds a LIMIT if the query doesn't already have one
- Sets a per-transaction statement_timeout (SET LOCAL), so a slow query can't hang the server
"""

import time

import sqlglot
from sqlglot import exp
from sqlalchemy import text

from app.db.session import target_engine, write_engine, app_engine
from app.config import settings


def _set_timeout(conn) -> None:
    """Applies to the current transaction only, so it also works behind Neon's pooler.
    Only runs on PostgreSQL connections (ignored on SQLite).
    """
    try:
        if "postgres" in conn.engine.dialect.name.lower():
            conn.execute(text(f"SET LOCAL statement_timeout = {int(settings.query_timeout_seconds * 1000)}"))
    except Exception:
        pass


def _ensure_limit(sql: str, max_rows: int | None = None) -> str:
    """Make sure a SELECT can't return more than `max_rows` rows.

    max_rows is the user's "Maximum Rows Returned" from Settings (falls back to
    the .env value). If the model wrote its own LIMIT, it may lower the cap but
    never exceed it.
    """
    cap = max_rows or settings.max_rows_returned
    parsed = sqlglot.parse_one(sql, read="postgres")
    if isinstance(parsed, exp.Select):
        limit = parsed.args.get("limit")
        if not limit:
            parsed = parsed.limit(cap)
        else:
            try:
                if int(limit.expression.name) > cap:
                    parsed = parsed.limit(cap)
            except (ValueError, AttributeError):
                pass  # e.g. LIMIT ALL / a parameter — leave it alone
    return parsed.sql(dialect="postgres")


def execute_query(
    sql: str,
    max_rows: int | None = None,
    allowed_tables: set[str] | None = None,
) -> tuple[list[str], list[dict], float]:
    """Returns (column_names, rows_as_dicts, execution_time_ms).

    API callers pass the authenticated user's scoped table allowlist as a final
    execution-time guard. Internal maintenance/preview callers may omit it only
    after performing their own authorization and validation.
    """
    safe_sql = _ensure_limit(sql, max_rows)

    start = time.perf_counter()

    parsed = sqlglot.parse_one(safe_sql, read="postgres")
    tables_in_query = {t.name for t in parsed.find_all(exp.Table)}
    if allowed_tables is not None:
        unknown = tables_in_query - allowed_tables
        if unknown:
            raise PermissionError(
                "Query attempted to access table(s) outside the current user's scope: "
                + ", ".join(sorted(unknown))
            )

    # If any table is a user-uploaded CSV table stored in app_engine:
    if any(t.startswith("csv_") for t in tables_in_query):
        dialect = "sqlite" if "sqlite" in str(app_engine.url).lower() else "postgres"
        target_sql = parsed.sql(dialect=dialect)
        with app_engine.connect() as conn:
            with conn.begin():
                if "postgres" in conn.engine.dialect.name.lower():
                    conn.execute(text("SET TRANSACTION READ ONLY"))
                    _set_timeout(conn)
                result = conn.execute(text(target_sql))
                columns = list(result.keys())
                rows = [dict(zip(columns, row)) for row in result.fetchall()]
        elapsed_ms = (time.perf_counter() - start) * 1000
        return columns, rows, elapsed_ms

    with target_engine.connect() as conn:
        with conn.begin():
            # Belt-and-suspenders: even if a write somehow got past the
            # validator, Postgres itself will refuse to execute it here.
            conn.execute(text("SET TRANSACTION READ ONLY"))
            _set_timeout(conn)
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
    start = time.perf_counter()
    parsed = sqlglot.parse_one(sql, read="postgres")
    tables_in_query = {t.name.lower() for t in parsed.find_all(exp.Table)}

    # If writing to a user-uploaded CSV table stored in app_engine:
    if any(t.startswith("csv_") for t in tables_in_query):
        dialect = "sqlite" if "sqlite" in str(app_engine.url).lower() else "postgres"
        target_sql = parsed.sql(dialect=dialect)
        with app_engine.begin() as conn:
            _set_timeout(conn)
            result = conn.execute(text(target_sql))
            affected = max(result.rowcount, 0)
        return affected, (time.perf_counter() - start) * 1000

    if write_engine is None:
        raise WriteDisabledError("Write access is not configured on this server.")

    with write_engine.connect() as conn:
        with conn.begin():  # commits on success, rolls back on any exception
            _set_timeout(conn)
            result = conn.execute(text(sql))
            affected = max(result.rowcount, 0)
    return affected, (time.perf_counter() - start) * 1000


def execute_write_many(statements: list[str]) -> tuple[list[int], float]:
    """Runs several already-validated, user-confirmed statements in order inside
    ONE transaction (used for "delete it and everything that depends on it").
    All succeed together or none do. Returns ([rows_affected per statement], ms)."""
    start = time.perf_counter()
    counts: list[int] = []

    parsed_first = sqlglot.parse_one(statements[0], read="postgres")
    tables_first = {t.name.lower() for t in parsed_first.find_all(exp.Table)}

    if any(t.startswith("csv_") for t in tables_first):
        dialect = "sqlite" if "sqlite" in str(app_engine.url).lower() else "postgres"
        with app_engine.begin() as conn:
            _set_timeout(conn)
            for s in statements:
                target_sql = sqlglot.parse_one(s, read="postgres").sql(dialect=dialect)
                counts.append(max(conn.execute(text(target_sql)).rowcount, 0))
        return counts, (time.perf_counter() - start) * 1000

    if write_engine is None:
        raise WriteDisabledError("Write access is not configured on this server.")

    with write_engine.connect() as conn:
        with conn.begin():
            _set_timeout(conn)
            for s in statements:
                counts.append(max(conn.execute(text(s)).rowcount, 0))
    return counts, (time.perf_counter() - start) * 1000
