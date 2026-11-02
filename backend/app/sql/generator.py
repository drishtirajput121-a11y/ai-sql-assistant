"""
Ties together: find the relevant tables -> build schema context -> call the LLM ->
return generated SQL.

Accuracy design (why this isn't just "retrieve top-k tables and hope"):
  * Retrieval is hybrid: embeddings (meaning) + typo-tolerant name matching (rag/lexical.py).
  * If the schema is small (<= schema_full_context_max_tables) the model sees EVERY table,
    with the most relevant ones listed first. A retrieval mistake can then no longer hide
    the table the user actually meant. Only large schemas are narrowed to the top-k.
  * The model is told which tables the user's words most likely refer to, typos corrected.
"""

from dataclasses import dataclass

from app.config import settings
from app.context import conversation_memory
from app.core import llm_client
from app.rag.lexical import LexicalMatch
from app.rag.retriever import retrieve_with_hints
from app.sql.schema_introspector import get_schema
from app.sql.sql_text import tables_in_sql


@dataclass
class GenerationResult:
    sql: str
    tables_used: list[str]  # tables the generated SQL actually uses
    schema_context: str  # handed to the repair step (and the optimizer) afterwards
    is_ambiguous: bool = False  # True = doesn't look like a database question at all


def build_schema_context(schema: dict, retrieved: list) -> str:
    """Schema text for the prompt. Small schema -> all tables, relevant ones first."""
    relevant_names = [t.name for t in retrieved]
    if len(schema) > settings.schema_full_context_max_tables:
        return "\n".join(schema[n].as_text() for n in relevant_names)

    others = [n for n in schema if n not in relevant_names]
    parts = ["Most relevant to this question:"]
    parts += [f"- {schema[n].as_text()}" for n in relevant_names]
    if others:
        parts.append("\nOther tables:")
        parts += [f"- {schema[n].as_text()}" for n in others]
    return "\n".join(parts)


def format_hints(match: LexicalMatch) -> str:
    lines = []
    for word, table in match.corrections:
        lines.append(f'- "{word}" is probably a typo for the table `{table}`.')
    clearly_named = [t for t in match.mentioned if t not in {tb for _, tb in match.corrections}]
    if clearly_named:
        lines.append("- The wording refers to table(s): " + ", ".join(f"`{t}`" for t in clearly_named) + ".")
    return "\n".join(lines)


def generate_sql_for_question(question: str, session_id: str) -> GenerationResult:
    retrieved, lexical = retrieve_with_hints(question)

    if not retrieved:
        # Nothing in the schema was even weakly relevant — skip the LLM call entirely
        # rather than generating SQL for a guess. Saves an API call too.
        return GenerationResult(sql="", tables_used=[], schema_context="", is_ambiguous=True)

    schema = get_schema()
    schema_context = build_schema_context(schema, retrieved)

    sql = llm_client.generate_sql(
        question=question,
        schema_context=schema_context,
        conversation_context=conversation_memory.format_history_for_prompt(session_id),
        hints=format_hints(lexical),
    )

    # "Tables used" = what the SQL really touches (fall back to retrieval if it can't be read)
    tables_used = tables_in_sql(sql, schema.keys()) or [t.name for t in retrieved]
    return GenerationResult(sql=sql, tables_used=tables_used, schema_context=schema_context)
