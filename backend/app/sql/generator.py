"""
Ties together: retrieve relevant tables (RAG) -> build schema context ->
call the LLM -> return generated SQL. This is the "generation" half of
RAG — retrieval lives in app/rag/retriever.py.
"""

from dataclasses import dataclass

from app.rag.retriever import retrieve_relevant_tables
from app.context import conversation_memory
from app.core import llm_client


@dataclass
class GenerationResult:
    sql: str
    tables_used: list[str]
    schema_context: str  # handed to the validator + optimizer afterwards
    is_ambiguous: bool = False  # True = doesn't look like a database question at all


def generate_sql_for_question(question: str, session_id: str) -> GenerationResult:
    retrieved = retrieve_relevant_tables(question)

    if not retrieved:
        # Nothing in the schema was even weakly relevant — skip the LLM
        # call entirely rather than generating SQL for a guess. Saves an
        # API call too.
        return GenerationResult(sql="", tables_used=[], schema_context="", is_ambiguous=True)

    schema_context = "\n".join(t.info.as_text() for t in retrieved)
    tables_used = [t.name for t in retrieved]

    conversation_context = conversation_memory.format_history_for_prompt(session_id)

    sql = llm_client.generate_sql(
        question=question,
        schema_context=schema_context,
        conversation_context=conversation_context,
    )

    return GenerationResult(sql=sql, tables_used=tables_used, schema_context=schema_context)
