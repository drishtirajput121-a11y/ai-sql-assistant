"""
The actual "retrieval" half of RAG: given a question, find the top-k
most relevant tables out of the full schema, using cosine similarity
between embeddings. This is plain math (no AI here) — the AI part is
the embedding model itself (see embeddings.py) and the SQL-generation
LLM call downstream (see core/llm_client.py).

Table embeddings are computed once and cached; only the (cheap)
question embedding is computed per-request.
"""

import threading
from dataclasses import dataclass
import numpy as np

from app.sql.schema_introspector import get_schema, TableInfo
from app.rag.embeddings import embed_texts, embed_text
from app.rag.lexical import LexicalMatch, match_schema
from app.config import settings

_table_embeddings_cache: dict[str, np.ndarray] | None = None
_table_embeddings_lock = threading.Lock()


def _get_table_embeddings() -> dict[str, np.ndarray]:
    global _table_embeddings_cache
    if _table_embeddings_cache is not None:
        return _table_embeddings_cache

    with _table_embeddings_lock:  # warm-up thread and a first request must not both compute this
        if _table_embeddings_cache is not None:
            return _table_embeddings_cache

        schema = get_schema()
        table_names = list(schema.keys())
        descriptions = [schema[name].as_text() for name in table_names]

        if not descriptions:
            _table_embeddings_cache = {}
            return _table_embeddings_cache

        vectors = embed_texts(descriptions)
        _table_embeddings_cache = dict(zip(table_names, vectors))
        return _table_embeddings_cache


def warm_up() -> None:
    """Do the slow one-time work now (read the schema, load the embedding model, embed every
    table, run one throwaway encode) so the first real question isn't the one that pays for it."""
    get_schema()
    _get_table_embeddings()
    embed_text("warm up")


def refresh_table_embeddings() -> None:
    """Call this after schema_introspector.refresh_schema_cache() if the
    target database's structure changes mid-session."""
    global _table_embeddings_cache
    _table_embeddings_cache = None
    _get_table_embeddings()


# How much typo-tolerant NAME matching counts next to embedding similarity.
# (A table the user clearly named scores ~1.0 here, so it always clears the threshold.)
LEXICAL_WEIGHT = 0.6


@dataclass
class RetrievedTable:
    name: str
    score: float
    info: TableInfo


def retrieve_relevant_tables(
    question: str, top_k: int | None = None, similarity_threshold: float | None = None
) -> list[RetrievedTable]:
    return retrieve_with_hints(question, top_k, similarity_threshold)[0]


def retrieve_with_hints(
    question: str, top_k: int | None = None, similarity_threshold: float | None = None
) -> tuple[list[RetrievedTable], LexicalMatch]:
    """Returns tables relevant to the question, ranked by cosine similarity
    (a plain dot product, since embeddings are normalized).

    Unlike a fixed top-k, this filters by a similarity THRESHOLD first —
    a question about "customers" should retrieve just customers, not
    padding out to 5 tables it doesn't need. top_k still acts as a safety
    cap in case many tables score above the threshold for a broad question.
    """
    top_k = top_k or settings.schema_retrieval_top_k
    similarity_threshold = (
        similarity_threshold
        if similarity_threshold is not None
        else settings.schema_retrieval_similarity_threshold
    )

    schema = get_schema()
    table_embeddings = _get_table_embeddings()
    if not table_embeddings:
        return [], LexicalMatch()

    question_vec = embed_text(question)
    lexical = match_schema(question, schema)  # typo-tolerant name matching

    # score = meaning (embedding) + names (string match). Embeddings alone confuse
    # `orders` with `order_items` and ignore typos like "ordersa".
    scored = [
        RetrievedTable(
            name=name,
            score=float(np.dot(question_vec, vec)) + LEXICAL_WEIGHT * lexical.table_scores.get(name, 0.0),
            info=schema[name],
        )
        for name, vec in table_embeddings.items()
    ]
    scored.sort(key=lambda t: t.score, reverse=True)

    above_threshold = [t for t in scored if t.score >= similarity_threshold]
    if above_threshold:
        return above_threshold[:top_k], lexical

    # Nothing cleared the normal bar. If even the BEST match is very weak,
    # this probably isn't a database question at all (e.g. "hey", "thanks")
    # — return nothing so the caller can short-circuit before ever calling
    # the LLM, instead of confidently generating SQL for a random table.
    if scored and scored[0].score >= settings.schema_retrieval_min_floor:
        return scored[:1], lexical

    return [], lexical
