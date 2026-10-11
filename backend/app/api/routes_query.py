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

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_app_db
from app.db.models import QueryHistory
from app.schemas.query import QueryRequest, QueryResponse, ValidationResult, QueryDetails, ChartConfig
from app.sql import generator, validator, executor, schema_introspector
from app.viz import chart_selector
from app.core import llm_client
from app.context import conversation_memory
from app.api.routes_rate_limit import get_daily_count, DAILY_LIMIT, _today_start
from datetime import timedelta

router = APIRouter(prefix="/api", tags=["query"])


@router.post("/query", response_model=QueryResponse)
def run_query(payload: QueryRequest, db: Session = Depends(get_app_db)):
    question = payload.message
    session_id = payload.session_id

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

    # 1. RAG retrieval + SQL generation
        # 1. RAG retrieval + SQL generation
    generation = generator.generate_sql_for_question(question, session_id)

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

    # 2. Validate before anything touches the real database
    allowed_tables = set(schema_introspector.get_all_table_names())
    validation = validator.validate_sql(generation.sql, allowed_tables)

    if not validation.passed:
        history_row = QueryHistory(
            session_id=session_id,
            question=question,
            generated_sql=generation.sql,
                        is_blocked=True,
            block_reason=validation.message,
            tables_used=",".join(generation.tables_used),
        )
        db.add(history_row)
        db.commit()

        return QueryResponse(
            intro="I generated a query but it didn't pass validation, so I didn't run it.",
            sql=generation.sql,
            validation=ValidationResult(passed=False, message=validation.message),
            columns=[],
            rows=[],
            chart=ChartConfig(chart_type="table"),
            explanation="",
            details=QueryDetails(database="PostgreSQL", execution_time_ms=0, rows_returned=0),
            tables_used=generation.tables_used,
            history_id=history_row.id,
        )

    # 3. Execute (read-only, limited, timed out)
    columns, rows, elapsed_ms = executor.execute_query(generation.sql)

    # 4. Pick a chart
    chart_choice = chart_selector.select_chart(columns, rows, generation.sql)

    # 5. Explain in plain English
    explanation = llm_client.explain_query(generation.sql)

    # 6. Remember this turn for follow-up questions
    conversation_memory.add_turn(session_id, question, generation.sql)

    # 7. Persist to history
    history_row = QueryHistory(
        session_id=session_id,
        question=question,
        generated_sql=generation.sql,
        explanation=explanation,
        is_blocked=False,
        chart_type=chart_choice.chart_type,
        rows_returned=len(rows),
        execution_time_ms=elapsed_ms,
        tables_used=",".join(generation.tables_used),
    )
    db.add(history_row)
    db.commit()
    db.refresh(history_row)

    return QueryResponse(
        intro=f"Here are the results for: \"{question}\"",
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
            database="PostgreSQL",
            execution_time_ms=round(elapsed_ms, 2),
            rows_returned=len(rows),
        ),
        tables_used=generation.tables_used,
        history_id=history_row.id,
    )
