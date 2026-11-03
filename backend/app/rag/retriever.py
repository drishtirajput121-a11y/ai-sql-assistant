"""
Picks which tables are relevant to a question.

Retrieval is plain, typo-tolerant name matching (see lexical.py) — no ML model.
That keeps the server small enough for a free Render instance (no PyTorch, no
model download) and costs nothing per request.

* Small schemas (<= SCHEMA_FULL_CONTEXT_MAX_TABLES): the LLM is shown EVERY table.
  Retrieval only decides which ones are listed first, so it can never hide the
  table the user meant, and a question without any table name still works
  ("who spends the most?").
* Large schemas: only the top-k best-matching tables are sent to the LLM, and a
  question that matches nothing at all is treated as "not a database question".
"""

from dataclasses import dataclass

from app.config import settings
from app.rag.lexical import LexicalMatch, match_schema
from app.sql.schema_introspector import TableInfo, get_schema


@dataclass
class RetrievedTable:
    name: str
    score: float
    info: TableInfo


def warm_up() -> None:
    """Read the target schema once at startup so the first question doesn't pay for it."""
    get_schema()


def retrieve_with_hints(
    question: str, top_k: int | None = None, min_score: float | None = None,
    user_id: str | None = None, workspace_id: str | None = None,
) -> tuple[list[RetrievedTable], LexicalMatch]:
    """Returns (relevant tables, best first) and the typo/mention hints for the prompt."""
    top_k = top_k or settings.schema_retrieval_top_k
    min_score = settings.schema_retrieval_min_score if min_score is None else min_score

    schema = get_schema(user_id=user_id, workspace_id=workspace_id)
    if not schema:
        return [], LexicalMatch()

    lexical = match_schema(question, schema)
    scored = sorted(
        (RetrievedTable(name, lexical.table_scores.get(name, 0.0), info) for name, info in schema.items()),
        key=lambda t: t.score,
        reverse=True,
    )

    if len(schema) <= settings.schema_full_context_max_tables:
        # The LLM sees every table anyway; keep the best guess(es) first.
        matches = [t for t in scored if t.score >= min_score][:top_k]
        return matches or scored[:1], lexical

    matches = [t for t in scored if t.score >= min_score][:top_k]
    return matches, lexical  # empty -> the caller treats it as "not a database question"
