"""
POST /api/query/confirm — the user's answer to "this will change your data, continue?"

  confirm = false  ->  discard the pending statement, nothing runs
  confirm = true   ->  re-validate, then run the statement THE SERVER STORED
                       (never SQL from the request) on the write-capable role

The request carries only a one-time token, so a client can't approve one
statement and run another. See sql/pending_writes.py.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.db.models import QueryHistory
from app.db.session import get_app_db
from app.schemas.query import (
    ChartConfig, ConfirmRequest, QueryDetails, QueryResponse, ValidationResult,
)
from app.sql import executor, pending_writes, schema_introspector, write_validator

router = APIRouter(prefix="/api/query", tags=["write"])


def _history_row(db: Session, history_id: str) -> QueryHistory | None:
    return db.query(QueryHistory).filter(QueryHistory.id == history_id).first()


def _db_error_message(exc: DBAPIError) -> str:
    # First line of Postgres' own message, e.g. 'update or delete on table "orders"
    # violates foreign key constraint ...' — useful and doesn't leak a stack trace.
    return str(getattr(exc, "orig", exc)).strip().splitlines()[0]


@router.post("/confirm")
def confirm_write(payload: ConfirmRequest, db: Session = Depends(get_app_db)):
    # ---- "No" ----
    if not payload.confirm:
        pending = pending_writes.take(payload.token, payload.session_id)
        if pending is not None:
            row = _history_row(db, pending.history_id)
            if row is not None:
                row.block_reason = "Cancelled by you — nothing was changed."
                db.commit()
        return {"status": "cancelled"}

    # ---- "Yes": make sure writing is even possible BEFORE consuming the token ----
    if not settings.write_database_url:
        raise HTTPException(
            status_code=409,
            detail="Write access isn't enabled on this server. Set WRITE_DATABASE_URL "
            "(see seed/03_write_role.sql) and restart the backend. Nothing was changed.",
        )

    pending = pending_writes.take(payload.token, payload.session_id)
    if pending is None:
        raise HTTPException(
            status_code=410,
            detail="This confirmation expired or was already used. Please ask again. Nothing was changed.",
        )

    row = _history_row(db, pending.history_id)

    # Defense in depth: re-run the safety checks against the CURRENT schema.
    allowed_tables = set(schema_introspector.get_all_table_names())
    check = write_validator.validate_write_sql(pending.sql, allowed_tables)
    if not check.passed:
        if row is not None:
            row.block_reason = check.message
            db.commit()
        raise HTTPException(status_code=400, detail=f"{check.message} Nothing was changed.")

    try:
        affected, elapsed_ms = executor.execute_write(pending.sql)
    except executor.WriteDisabledError as exc:
        raise HTTPException(status_code=409, detail=f"{exc} Nothing was changed.")
    except IntegrityError as exc:
        msg = _db_error_message(exc)
        if row is not None:
            row.block_reason = f"Failed: {msg}"
            db.commit()
        raise HTTPException(
            status_code=409,
            detail=f"The database refused the change because other data depends on it "
            f"(foreign key / constraint). Nothing was changed. Details: {msg}",
        )
    except DBAPIError as exc:
        msg = _db_error_message(exc)
        if row is not None:
            row.block_reason = f"Failed: {msg}"
            db.commit()
        raise HTTPException(status_code=400, detail=f"The database rejected the statement. Nothing was changed. Details: {msg}")

    # ---- success: update the history row that was logged as "not run" ----
    if row is not None:
        row.is_blocked = False
        row.block_reason = None
        row.chart_type = "table"
        row.rows_returned = affected
        row.execution_time_ms = elapsed_ms
        row.explanation = (
            f"{pending.statement_type} on {', '.join(pending.tables)} — "
            f"{affected} row(s) affected. Confirmed by the user before running."
        )
        db.commit()

    return QueryResponse(
        intro=f"Done — {pending.statement_type} affected {affected} row{'s' if affected != 1 else ''}.",
        sql=pending.sql,
        validation=ValidationResult(passed=True, message="You confirmed this change and it was executed."),
        columns=[],
        rows=[],
        chart=ChartConfig(chart_type="table"),
        explanation="",
        details=QueryDetails(
            database="PostgreSQL",
            execution_time_ms=round(elapsed_ms, 2),
            rows_returned=0,
            query_type="Write (confirmed)",
        ),
        tables_used=pending.tables,
        history_id=pending.history_id,
        rows_affected=affected,
    )
