from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core import llm_client
from app.db.models import QueryHistory
from app.db.session import get_app_db
from app.sql.schema_introspector import get_schema

router = APIRouter(prefix="/api", tags=["explain"])


class SQLPayload(BaseModel):
    sql: str


class ExplainPayload(BaseModel):
    sql: str = Field(min_length=1, max_length=5000)
    history_id: str | None = None  # if given, the explanation is also saved on that history row


@router.post("/explain")
def explain(payload: ExplainPayload, db: Session = Depends(get_app_db)):
    """Plain-English explanation of a query.

    This used to run INSIDE /api/query, so every question waited for a second LLM call
    before showing any results. Now /api/query answers straight away and the frontend
    fetches this in the background while you're already looking at the table."""
    text = llm_client.explain_query(payload.sql)
    if payload.history_id and text:
        row = db.get(QueryHistory, payload.history_id)
        if row is not None and not row.explanation:
            row.explanation = text
            db.commit()
    return {"explanation": text}


@router.post("/optimize")
def optimize(payload: SQLPayload):
    # Full schema here (not just the RAG-retrieved subset) since the
    # optimizer may want to suggest an index on a column not referenced
    # in the query itself.
    schema = get_schema()
    schema_context = "\n".join(t.as_text() for t in schema.values())
    suggestion = llm_client.optimize_query(payload.sql, schema_context)
    return {"suggestion": suggestion}


@router.post("/explain-simple")
def explain_simple(payload: SQLPayload):
    explanation = llm_client.explain_simple(payload.sql)
    return {"explanation": explanation}
