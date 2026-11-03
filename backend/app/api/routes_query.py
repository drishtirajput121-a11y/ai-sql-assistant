"""
The main pipeline endpoint. One request here does everything the
frontend chat card shows:

  question -> (RAG) retrieve relevant tables -> LLM generates SQL
  -> validator checks it's safe -> executor runs it read-only
  -> chart_selector picks a visualization -> explanation generated
  -> everything saved to history -> full response returned

Each step is a separate module (sql/generator, sql/validator,
sql/executor, viz/chart_selector) so you can test/demo/explain any one
of them in isolation.
"""

import logging
import time

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import DataError, DBAPIError, ProgrammingError
from sqlalchemy.orm import Session

from app.db.session import get_app_db
from app.db.models import QueryHistory, User, Workspace, WorkspaceMember, CsvUpload
import json
from app.schemas.query import (
    QueryRequest, QueryResponse, ValidationResult, QueryDetails, ChartConfig, WriteConfirmation,
)
from app.sql import generator, validator, executor, schema_introspector, write_validator, pending_writes, sql_text
from app.config import settings
from app.api.routes_settings import get_user_prefs
from app.auth.deps import get_current_user
from app.viz import chart_selector
from app.core import llm_client
from app.context import conversation_memory
from app.api.routes_rate_limit import get_daily_count, DAILY_LIMIT, _today_start
from datetime import timedelta

router = APIRouter(prefix="/api", tags=["query"])
perf_log = logging.getLogger("uvicorn.error")  # shows up in the normal uvicorn console


def _db_error_line(exc: DBAPIError) -> str:
    """First line of Postgres' own message, e.g. 'column "total" does not exist'."""
    return str(getattr(exc, "orig", exc)).strip().splitlines()[0]


def _is_fixable(validation_message: str) -> bool:
    """Mistakes the model can correct when shown the error (wrong name, bad syntax) —
    as opposed to safety blocks (DROP, multiple statements...) which must never be retried."""
    return any(k in validation_message for k in ("unknown table", "unknown column", "failed to parse"))


def _answer_line(rows: int, tables: list[str], cap: int, repaired: bool) -> str:
    """What the user sees above the results (instead of echoing their own question back)."""
    names = ", ".join(tables)
    if rows == 0:
        text = f"No rows found in {names}." if names else "No rows found."
    else:
        text = f"Found {rows:,} row{'s' if rows != 1 else ''}" + (f" from {names}." if names else ".")
    if rows >= cap:
        text += f" Showing the first {cap:,} — raise Maximum Rows in Settings to see more."
    if repaired:
        text += " (My first attempt had an error, so I corrected it automatically.)"
    return text


@router.post("/query", response_model=QueryResponse)
def run_query(
    payload: QueryRequest,
    db: Session = Depends(get_app_db),
    user: User = Depends(get_current_user),
):
    question = payload.message
    session_id = payload.session_id
    request_start = time.perf_counter()

    # ── Rate-limit check: 100 queries per day ──
    used_today = get_daily_count(db, session_id)
    if used_today >= DAILY_LIMIT:
        reset_at = _today_start() + timedelta(days=1)
        raise HTTPException(
            status_code=429,
            detail={
                "message": "Daily query limit reached (100/100). Buy a subscription to continue or wait for the next day.",
                "limit": DAILY_LIMIT,
                "used": used_today,
                "reset_at": reset_at.isoformat(),
            },
        )

    # ── Workspace & Role permission checks ──
    # If no workspace_id is provided, the user is in their personal workspace where they are owner/admin.
    user_role = "admin" if not payload.workspace_id else "analyst"
    restricted_tables = None
    restricted_columns = None
    if payload.workspace_id:
        ws = db.get(Workspace, payload.workspace_id)
        if not ws:
            raise HTTPException(404, "Workspace not found.")
        if ws:
            if ws.owner_id == user.id:
                user_role = "admin"
            else:
                m = db.query(WorkspaceMember).filter(
                    WorkspaceMember.workspace_id == payload.workspace_id,
                    WorkspaceMember.user_id == user.id
                ).first()
                if not m:
                    raise HTTPException(403, "You are not a member of this workspace.")
                user_role = m.role

            if ws.restricted_tables:
                restricted_tables = {t.strip().lower() for t in ws.restricted_tables.split(",") if t.strip()}
            if ws.restricted_columns:
                restricted_columns = {c.strip().lower() for c in ws.restricted_columns.split(",") if c.strip()}

    if user_role == "viewer":
        return QueryResponse(
            intro="Permission restricted: Viewers have read-only access in this workspace.",
            sql="",
            validation=ValidationResult(
                passed=False,
                message="Permission denied: Viewers cannot execute SQL queries in this workspace. Please ask an Admin or Analyst."
            ),
            columns=[],
            rows=[],
            chart=ChartConfig(chart_type="table"),
            explanation="",
            details=QueryDetails(database="PostgreSQL", execution_time_ms=0, rows_returned=0),
            tables_used=[],
            history_id="",
        )

    # 1. RAG retrieval + SQL generation
    generation = generator.generate_sql_for_question(
        question,
        session_id,
        user_id=str(user.id),
        workspace_id=str(payload.workspace_id) if payload.workspace_id else None,
    )

    if generation.is_ambiguous:
        return QueryResponse(
            intro="I'm not sure that's a question about your database — try something "
            'like "show me all customers" or "total sales by category".',
            sql="",
            validation=ValidationResult(passed=False, message="No relevant tables found for this question."),
            columns=[],
            rows=[],
            chart=ChartConfig(chart_type="table"),
            explanation="",
            details=QueryDetails(database="PostgreSQL", execution_time_ms=0, rows_returned=0),
            tables_used=[],
            history_id="",
        )

    # 1b. Does the user want to CHANGE data (INSERT/UPDATE/DELETE)? Those never
    #     run directly here. They're validated, stored server-side, and sent back with a
    #     confirmation request — see routes_write.py for what "Yes" does.
    if write_validator.classify_sql(generation.sql) == "write":
        # Check if this write is targeting tables that the current user owns (e.g. personal CSV)
        is_my_csv = False
        if not payload.workspace_id and any(t.startswith("csv_") for t in generation.tables_used):
            my_tables = {
                upload.table_name
                for upload in db.query(CsvUpload).filter(
                    CsvUpload.user_id == user.id,
                    CsvUpload.workspace_id.is_(None),
                ).all()
            }
            is_my_csv = bool(set(generation.tables_used) & my_tables)

        if user_role == "analyst" and not is_my_csv:
            return QueryResponse(
                intro="Write operation blocked by workspace permissions.",
                sql=generation.sql,
                validation=ValidationResult(
                    passed=False,
                    message="Permission denied: Analysts can only execute read-only queries (SELECT). Write operations require Admin permission."
                ),
                columns=[],
                rows=[],
                chart=ChartConfig(chart_type="table"),
                explanation="",
                details=QueryDetails(database="PostgreSQL", execution_time_ms=0, rows_returned=0),
                tables_used=generation.tables_used,
                history_id="",
            )
        return _propose_write(
            question, session_id, generation, db,
            workspace_id=payload.workspace_id,
            user_id=str(user.id),
        )

    # The user's saved Settings: row cap, default chart type, database name.
    prefs = get_user_prefs(db, user.id)
    scoped_schema = schema_introspector.get_schema(
        user_id=str(user.id),
        workspace_id=str(payload.workspace_id) if payload.workspace_id else None,
    )
    allowed_tables = set(scoped_schema.keys())

    # 2 + 3. Validate, then execute (read-only, capped to the user's max rows, timed out).
    # If the model made a FIXABLE mistake — a column that doesn't exist, a syntax error,
    # Postgres rejecting the query — it is shown the error and gets another go (see
    # settings.sql_max_repair_attempts). Safety blocks are never retried.
    sql = generation.sql
    repairs = 0
    exec_error = None
    db_start = time.perf_counter()
    while True:
        exec_error = None
        problem = None
        validation = validator.validate_sql(
            sql,
            allowed_tables,
            restricted_tables=restricted_tables,
            restricted_columns=restricted_columns,
            user_role=user_role,
            schema=scoped_schema,
        )

        if validation.passed:
            try:
                columns, rows, elapsed_ms = executor.execute_query(
                    sql, max_rows=prefs.max_rows, allowed_tables=allowed_tables
                )
                break
            except (ProgrammingError, DataError) as exc:  # bad column / syntax / type mismatch
                problem = exec_error = _db_error_line(exc)
            except DBAPIError as exc:  # timeout, connection trouble: rewriting the SQL won't help
                exec_error = _db_error_line(exc)
                break
        elif _is_fixable(validation.message):
            problem = validation.message

        if problem is None or repairs >= settings.sql_max_repair_attempts:
            break
        repairs += 1
        sql = llm_client.repair_sql(question, generation.schema_context, sql, problem)

    generation.sql = sql
    generation.tables_used = sql_text.tables_in_sql(sql, allowed_tables) or generation.tables_used

    # Only SQL that really ran is worth remembering; anything that failed is forgotten so a
    # repeat of the question gets a fresh attempt instead of replaying a mistake.
    if exec_error or not validation.passed:
        llm_client.drop_cached_sql(generation.cache_key)
    else:
        llm_client.cache_sql(generation.cache_key, sql)  # the repaired SQL, if it was repaired

    if exec_error:
        history_row = QueryHistory(
            session_id=session_id,
            question=question,
            generated_sql=sql,
            is_blocked=True,
            block_reason=f"Execution failed: {exec_error}",
            tables_used=",".join(generation.tables_used),
            workspace_id=payload.workspace_id,
        )
        db.add(history_row)
        db.commit()
        return QueryResponse(
            intro="I wrote a query, but the database couldn't run it. Try rephrasing your question "
            "or naming the table you mean.",
            sql=sql,
            validation=ValidationResult(passed=False, message=f"Database error: {exec_error}"),
            columns=[],
            rows=[],
            chart=ChartConfig(chart_type="table"),
            explanation="",
            details=QueryDetails(database=prefs.database_display_name, execution_time_ms=0, rows_returned=0),
            tables_used=generation.tables_used,
            history_id=history_row.id,
        )

    if not validation.passed:
        history_row = QueryHistory(
            session_id=session_id,
            question=question,
            generated_sql=sql,
            is_blocked=True,
            block_reason=validation.message,
            tables_used=",".join(generation.tables_used),
            workspace_id=payload.workspace_id,
        )
        db.add(history_row)
        db.commit()

        return QueryResponse(
            intro="I generated a query but it didn't pass validation, so I didn't run it.",
            sql=sql,
            validation=ValidationResult(passed=False, message=validation.message),
            columns=[],
            rows=[],
            chart=ChartConfig(chart_type="table"),
            explanation="",
            details=QueryDetails(database=prefs.database_display_name, execution_time_ms=0, rows_returned=0),
            tables_used=generation.tables_used,
            history_id=history_row.id,
        )

    # 4. Pick a chart (bar / line / table — the user's default, when the data allows it)
    chart_choice = chart_selector.select_chart(
        columns, rows, generation.sql, preferred=prefs.default_chart_type
    )

    # 5. (The plain-English explanation is NOT generated here any more. It was a second,
    #    blocking LLM call that delayed every result. The frontend now requests it from
    #    POST /api/explain after the results are already on screen.)
    explanation = ""

    # 6. Remember this turn for follow-up questions
    conversation_memory.add_turn(session_id, question, generation.sql)

    # 7. Persist to history
    history_row = QueryHistory(
        session_id=session_id,
        question=question,
        generated_sql=generation.sql,
        explanation=None,  # filled in later by /api/explain
        is_blocked=False,
        chart_type=chart_choice.chart_type,
        rows_returned=len(rows),
        execution_time_ms=elapsed_ms,
        tables_used=",".join(generation.tables_used),
        workspace_id=payload.workspace_id,
    )
    db.add(history_row)
    db.commit()
    db.refresh(history_row)

    # One line per question showing where the time went (visible in the uvicorn console).
    t = generation.timings_ms
    perf_log.info(
        "query timing: total=%.0fms | retrieve=%.0fms | llm=%.0fms%s | validate+db=%.0fms%s",
        (time.perf_counter() - request_start) * 1000,
        t.get("retrieve", 0),
        t.get("llm", 0),
        " (cached)" if generation.from_cache else "",
        (time.perf_counter() - db_start) * 1000,
        f" | repairs={repairs}" if repairs else "",
    )

    # Mask any sensitive columns if querying CSV tables
    for t in generation.tables_used:
        if t.startswith('csv_'):
            upload_query = db.query(CsvUpload).filter(CsvUpload.table_name == t)
            if payload.workspace_id:
                upload_query = upload_query.filter(CsvUpload.workspace_id == payload.workspace_id)
            else:
                upload_query = upload_query.filter(
                    CsvUpload.user_id == user.id,
                    CsvUpload.workspace_id.is_(None),
                )
            upload = upload_query.first()
            if upload and upload.sensitive_columns:
                try:
                    sens_list = set(json.loads(upload.sensitive_columns))
                    for r in rows:
                        for col in columns:
                            if col in sens_list:
                                r[col] = '*** hidden ***'
                except Exception:
                    pass

    return QueryResponse(
        intro=_answer_line(len(rows), generation.tables_used, prefs.max_rows, repairs > 0),
        sql=generation.sql,
        validation=ValidationResult(passed=True, message=validation.message),
        columns=columns,
        rows=rows,
        chart=ChartConfig(
            chart_type=chart_choice.chart_type,
            x_key=chart_choice.x_key,
            y_key=chart_choice.y_key,
            reason=chart_choice.reason,
        ),
        explanation=explanation,
        details=QueryDetails(
            database=prefs.database_display_name,
            execution_time_ms=round(elapsed_ms, 2),
            rows_returned=len(rows),
        ),
        tables_used=generation.tables_used,
        history_id=history_row.id,
    )


def _propose_write(
    question: str, session_id: str, generation, db: Session,
    workspace_id: str | None = None, user_id: str | None = None,
) -> QueryResponse:
    """Validate a data-changing statement and ask the user before doing anything."""
    allowed_tables = set(schema_introspector.get_all_table_names(
        user_id=user_id,
        workspace_id=str(workspace_id) if workspace_id else None,
    ))
    scoped_schema = schema_introspector.get_schema(
        user_id=user_id,
        workspace_id=str(workspace_id) if workspace_id else None,
    )
    check = write_validator.validate_write_sql(generation.sql, allowed_tables, schema=scoped_schema)

    if not check.passed:
        row = QueryHistory(
            session_id=session_id,
            question=question,
            generated_sql=generation.sql,
            is_blocked=True,
            block_reason=check.message,
            tables_used=",".join(generation.tables_used),
            workspace_id=workspace_id,
        )
        db.add(row)
        db.commit()
        return QueryResponse(
            intro="I generated a statement that changes data, but it didn't pass the safety checks, so I didn't run it.",
            sql=generation.sql,
            validation=ValidationResult(passed=False, message=check.message),
            columns=[],
            rows=[],
            chart=ChartConfig(chart_type="table"),
            explanation="",
            details=QueryDetails(database="PostgreSQL", execution_time_ms=0, rows_returned=0),
            tables_used=generation.tables_used,
            history_id=row.id,
        )

    estimated = write_validator.estimate_affected_rows(check.statement)

    # Logged right away (counts toward the daily limit, appears in History).
    # Starts as "not run"; routes_write.confirm flips it to executed / cancelled.
    row = QueryHistory(
        session_id=session_id,
        question=question,
        generated_sql=generation.sql,
        is_blocked=True,
        block_reason="Data-changing request — waiting for confirmation, so it has not run.",
        tables_used=",".join(generation.tables_used),
        workspace_id=workspace_id,
    )
    db.add(row)
    db.commit()

    pending = pending_writes.create(
        session_id=session_id,
        sql=generation.sql,
        statement_type=check.statement_type,
        tables=check.tables,
        history_id=row.id,
    )

    is_csv_target = any(t.startswith("csv_") for t in check.tables)
    write_enabled = is_csv_target or (settings.write_database_url is not None and settings.write_database_url != "")

    return QueryResponse(
        intro=f"This request would change data in your database ({check.statement_type}). I haven't run anything yet.",
        sql=generation.sql,
        validation=ValidationResult(passed=True, message=check.message),
        columns=[],
        rows=[],
        chart=ChartConfig(chart_type="table"),
        explanation="",
        details=QueryDetails(
            database="PostgreSQL", execution_time_ms=0, rows_returned=0, query_type="Write (needs confirmation)"
        ),
        tables_used=generation.tables_used,
        history_id=row.id,
        confirmation=WriteConfirmation(
            token=pending.token,
            statement_type=check.statement_type,
            tables=check.tables,
            estimated_rows=estimated,
            affects_all_rows=check.affects_all_rows,
            write_enabled=write_enabled,
            expires_in_seconds=settings.write_confirmation_ttl_seconds,
        ),
    )
