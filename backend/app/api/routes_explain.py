from fastapi import APIRouter
from pydantic import BaseModel

from app.core import llm_client
from app.sql.schema_introspector import get_schema

router = APIRouter(prefix="/api", tags=["explain"])


class SQLPayload(BaseModel):
    sql: str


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
