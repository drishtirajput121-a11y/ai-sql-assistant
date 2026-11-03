"""
POST /api/query/confirm — the user's answer to "this will change your data, continue?"

  confirm = false  ->  discard the pending statement, nothing runs
  confirm = true   ->  re-validate, then run the statement THE SERVER STORED
                       (never SQL from the request) on the write-capable role

The request carries only a one-time token, so a client can't approve one
statement and run another. See sql/pending_writes.py.

Second question: if a confirmed DELETE is refused because other rows still
reference it (foreign key), the response is 409 {code: "dependent_rows", token, dependents}.
That token is a NEW pending entry (kind="cascade"); confirming it deletes the
dependent rows first and then the original row, all in one transaction.
"""

import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.db.models import QueryHistory, CsvUpload, User
from app.db.session import get_app_db, app_engine
from app.auth.deps import get_current_user
from app.api.routes_workspace import _require_admin
from app.schemas.query import (
    ChartConfig, ConfirmRequest, QueryDetails, QueryResponse, ValidationResult,
)
from app.sql import cascade, executor, pending_writes, schema_introspector, write_validator

router = APIRouter(prefix="/api/query", tags=["write"])

FK_VIOLATION = "23503"  # Postgres SQLSTATE: foreign_key_violation


def _history_row(db: Session, history_id: str) -> QueryHistory | None:
    return db.query(QueryHistory).filter(QueryHistory.id == history_id).first()


def _db_error_message(exc: DBAPIError) -> str:
    # First line of Postgres' own message — useful, and no stack trace leaked.
    return str(getattr(exc, "orig", exc)).strip().splitlines()[0]


def _is_fk_violation(exc: DBAPIError) -> bool:
    return getattr(getattr(exc, "orig", None), "pgcode", None) == FK_VIOLATION


def _cascade_steps(sql: str, allowed_tables: set[str]):
    """Derive + validate the dependent-row deletes for a DELETE. None if not possible/safe."""
    try:
        statement = write_validator._parse(sql)[0]
        steps = cascade.plan_for_delete(statement)
    except Exception:
        return None, None
    if not steps:
        return None, None
    # Every generated statement goes through the same checks as user-facing ones.
    for step in steps:
        if not write_validator.validate_write_sql(step.delete_sql, allowed_tables).passed:
            return None, None
    return statement, steps


def _offer_cascade(pending, allowed_tables: set[str]) -> dict | None:
    """Build the 'other data depends on this — delete that too?' question."""
    if pending.statement_type != "DELETE":
        return None
    _, steps = _cascade_steps(pending.sql, allowed_tables)
    if not steps:
        return None

    dependents = []
    for step in steps:
        rows = None
        try:  # preview through the READ-ONLY connection
            _, result, _ = executor.execute_query(step.count_sql)
            rows = int(next(iter(result[0].values())))
        except Exception:
            pass
        dependents.append({"table": step.table, "rows": rows})

    offer = pending_writes.create(
        session_id=pending.session_id,
        sql=pending.sql,
        statement_type="DELETE",
        tables=pending.tables,
        history_id=pending.history_id,
        kind="cascade",
    )
    return {
        "code": "dependent_rows",
        "message": "Other data depends on this. Nothing was changed.",
        "token": offer.token,
        "dependents": dependents,
        "expires_in_seconds": settings.write_confirmation_ttl_seconds,
    }


@router.post("/confirm")
def confirm_write(
    payload: ConfirmRequest,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    # ---- "No" ----
    if not payload.confirm:
        pending = pending_writes.take(payload.token, payload.session_id)
        if pending is not None:
            row = _history_row(db, pending.history_id)
            if row is not None:
                row.block_reason = "Cancelled by you — nothing was changed."
                db.commit()
        return {"status": "cancelled"}

    pending = pending_writes.take(payload.token, payload.session_id)
    if pending is None:
        raise HTTPException(
            status_code=410,
            detail="This confirmation expired or was already used. Please ask again. Nothing was changed.",
        )

    # Authorization is checked again at confirmation time. A role may have
    # changed after the write proposal was created, so never trust the role
    # observed by /api/query earlier.
    row = _history_row(db, pending.history_id)
    if row is None:
        raise HTTPException(404, "The pending query history was not found. Nothing was changed.")

    if row.workspace_id:
        # Only the workspace owner/admin may confirm workspace data changes.
        _require_admin(row.workspace_id, current_user, db)

    # Validate CSV ownership/scope independently of the query's workspace ID.
    # This prevents an admin of Workspace A from using a request associated
    # with A to modify a personal CSV or a CSV belonging to Workspace B.
    csv_tables = [t for t in (pending.tables or []) if t.startswith("csv_")]
    if csv_tables:
        uploads = db.query(CsvUpload).filter(
            CsvUpload.table_name.in_(csv_tables)
        ).all()
        uploads_by_table = {upload.table_name: upload for upload in uploads}
        for table_name in csv_tables:
            upload = uploads_by_table.get(table_name)
            if upload is None:
                raise HTTPException(403, "The CSV table is not available to this request.")

            if row.workspace_id:
                if upload.workspace_id != row.workspace_id:
                    raise HTTPException(
                        403,
                        "You can only modify CSV files belonging to this workspace."
                    )
            elif upload.workspace_id is not None or upload.user_id != current_user.id:
                raise HTTPException(
                    403,
                    "You can only modify CSV files in your personal space that you uploaded."
                )

    # Check if target tables are user-uploaded CSV tables stored in app_engine
    is_csv_write = any(t.startswith("csv_") for t in (pending.tables or []))

    # ---- "Yes": make sure writing is even possible BEFORE consuming the token ----
    if not is_csv_write and not settings.write_database_url:
        raise HTTPException(
            status_code=409,
            detail="Write access isn't enabled on this server. Set WRITE_DATABASE_URL "
            "(see seed/03_write_role.sql) and restart the backend. Nothing was changed.",
        )

    # Defense in depth: re-run the safety checks against the CURRENT schema.
    scoped_schema = schema_introspector.get_schema(
        user_id=str(current_user.id),
        workspace_id=str(row.workspace_id) if row.workspace_id else None,
    )
    allowed_tables = set(scoped_schema.keys())
    check = write_validator.validate_write_sql(pending.sql, allowed_tables, schema=scoped_schema)
    if not check.passed:
        if row is not None:
            row.block_reason = check.message
            db.commit()
        raise HTTPException(status_code=400, detail=f"{check.message} Nothing was changed.")

    # What exactly will run?
    breakdown = None
    if pending.kind == "cascade":
        statement, steps = _cascade_steps(pending.sql, allowed_tables)
        if not steps:
            raise HTTPException(
                status_code=409,
                detail="Couldn't safely work out which dependent rows to delete. Nothing was changed.",
            )
        statements = [s.delete_sql for s in steps] + [pending.sql]
        labels = [s.table for s in steps] + [statement.this.name]
    else:
        statements, labels = [pending.sql], []

    try:
        if pending.kind == "cascade":
            counts, elapsed_ms = executor.execute_write_many(statements)
            affected = sum(counts)
            breakdown = [{"table": t, "rows": n} for t, n in zip(labels, counts)]
        else:
            affected, elapsed_ms = executor.execute_write(pending.sql)
    except executor.WriteDisabledError as exc:
        raise HTTPException(status_code=409, detail=f"{exc} Nothing was changed.")
    except IntegrityError as exc:
        # The "second question": a DELETE blocked by rows that depend on it.
        if pending.kind == "single" and _is_fk_violation(exc):
            offer = _offer_cascade(pending, allowed_tables)
            if offer is not None:
                raise HTTPException(status_code=409, detail=offer)
        msg = _db_error_message(exc)
        if row is not None:
            row.block_reason = f"Failed: {msg}"
            db.commit()
        raise HTTPException(
            status_code=409,
            detail="The database refused the change because other data depends on it "
            f"(foreign key / constraint). Nothing was changed. Details: {msg}",
        )
    except DBAPIError as exc:
        msg = _db_error_message(exc)
        if row is not None:
            row.block_reason = f"Failed: {msg}"
            db.commit()
        raise HTTPException(
            status_code=400,
            detail=f"The database rejected the statement. Nothing was changed. Details: {msg}",
        )

    # If writing to a CSV table, update CsvUpload.row_count in the database
    if is_csv_write:
        for t in pending.tables:
            if t.startswith("csv_"):
                upload = db.query(CsvUpload).filter(CsvUpload.table_name == t).first()
                if upload:
                    try:
                        with app_engine.connect() as conn:
                            res = conn.execute(text(f'SELECT COUNT(*) FROM "{t}"')).scalar()
                            upload.row_count = int(res) if res is not None else 0
                            db.commit()
                    except Exception:
                        pass
        try:
            schema_introspector.refresh_schema_cache()
        except Exception:
            pass

    # ---- success: update the history row that was logged as "not run" ----
    summary = f"{pending.statement_type} on {', '.join(pending.tables)} — {affected} row(s) affected."
    if breakdown:
        summary += " Deleted together with dependent rows (" + ", ".join(
            f"{b['table']}: {b['rows']}" for b in breakdown
        ) + ")."
    if row is not None:
        row.is_blocked = False
        row.block_reason = None
        row.chart_type = "table"
        row.rows_returned = affected
        row.execution_time_ms = elapsed_ms
        row.explanation = summary + " Confirmed by the user before running."
        db.commit()

    # Fetch updated table data so the user can inspect the new state & download CSV
    post_columns: list[str] = []
    post_rows: list[dict] = []
    if pending.tables:
        primary_table = pending.tables[0]
        try:
            fetch_sql = f'SELECT * FROM "{primary_table}"'
            post_columns, post_rows, _ = executor.execute_query(
                fetch_sql,
                max_rows=settings.max_rows_returned,
                allowed_tables=allowed_tables,
            )

            # Mask sensitive columns (e.g. password, token, or user-hidden columns)
            sens_set = set()
            for t in pending.tables:
                if t.startswith("csv_"):
                    upload_query = db.query(CsvUpload).filter(CsvUpload.table_name == t)
                    if row.workspace_id:
                        upload_query = upload_query.filter(CsvUpload.workspace_id == row.workspace_id)
                    else:
                        upload_query = upload_query.filter(
                            CsvUpload.user_id == current_user.id,
                            CsvUpload.workspace_id.is_(None),
                        )
                    upload = upload_query.first()
                    if upload and upload.sensitive_columns:
                        try:
                            sens_set.update(s.lower().strip() for s in json.loads(upload.sensitive_columns))
                        except Exception:
                            pass

            from app.api.routes_csv import _is_sensitive
            for r in post_rows:
                for col in post_columns:
                    col_clean = col.split(".")[-1].lower().strip()
                    if col_clean in sens_set or _is_sensitive(col_clean):
                        r[col] = "*** hidden ***"
        except Exception:
            pass

    return QueryResponse(
        intro=f"Done — {affected} row{'s' if affected != 1 else ''} deleted in total."
        if breakdown
        else f"Done — {pending.statement_type} affected {affected} row{'s' if affected != 1 else ''}.",
        sql=";\n".join(statements) if breakdown else pending.sql,
        validation=ValidationResult(passed=True, message="You confirmed this change and it was executed."),
        columns=post_columns,
        rows=post_rows,
        chart=ChartConfig(chart_type="table"),
        explanation="",
        details=QueryDetails(
            database="PostgreSQL",
            execution_time_ms=round(elapsed_ms, 2),
            rows_returned=len(post_rows),
            query_type="Write (confirmed, with dependent rows)" if breakdown else "Write (confirmed)",
        ),
        tables_used=pending.tables,
        history_id=pending.history_id,
        rows_affected=affected,
        breakdown=breakdown,
    )
