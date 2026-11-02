"""
The actual "retrieval" half of RAG: given a question, find the top-k
most relevant tables out of the full schema, using cosine similarity
between embeddings. This is plain math (no AI here) — the AI part is
the embedding model itself (see embeddings.py) and the SQL-generation
LLM call downstream (see core/llm_client.py).

Table embeddings are computed once and cached; only the (cheap)
question embedding is computed per-request.
"""

import re
from dataclasses import dataclass
import numpy as np

from app.sql.schema_introspector import get_schema, TableInfo
from app.rag.embeddings import embed_texts, embed_text
from app.config import settings

_table_embeddings_cache: dict[str, np.ndarray] | None = None


def _get_table_embeddings() -> dict[str, np.ndarray]:
    global _table_embeddings_cache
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


def refresh_table_embeddings() -> None:
    """Call this after schema_introspector.refresh_schema_cache() if the
    target database's structure changes mid-session."""
    global _table_embeddings_cache
    _table_embeddings_cache = None
    _get_table_embeddings()


def _name_variants(table_name: str) -> list[str]:
    """Ways a person might write a table's name in a question:
    'order_items' -> 'order items', 'order item'; 'orders' -> 'orders', 'order'."""
    base = table_name.lower().replace("_", " ")
    variants = {base}
    if base.endswith("ies"):
        variants.add(base[:-3] + "y")
    elif base.endswith("s"):
        variants.add(base[:-1])
    else:
        variants.add(base + "s")
    return sorted(variants, key=len, reverse=True)


def _name_match_length(question: str, table_name: str) -> int:
    """Length of the longest spelling of the table name found in the question
    as a whole word / phrase, or 0 if the question doesn't mention the table."""
    q = " " + re.sub(r"[^a-z0-9]+", " ", question.lower().replace("_", " ")) + " "
    for variant in _name_variants(table_name):
        if f" {variant} " in q:
            return len(variant)
    return 0


@dataclass
class RetrievedTable:
    name: str
    score: float
    info: TableInfo


def retrieve_relevant_tables(
    question: str, top_k: int | None = None, similarity_threshold: float | None = None
) -> list[RetrievedTable]:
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
        return []

    question_vec = embed_text(question)

    scored = []
    for name, vec in table_embeddings.items():
        score = float(np.dot(question_vec, vec))
        # Embeddings are fuzzy: "show all orders" can score `order_items` above `orders`.
        # If the person literally names a table, that table goes first (longer / more
        # specific names, e.g. "order items", beat shorter ones, e.g. "order").
        matched = _name_match_length(question, name)
        if matched:
            score = 1.0 + matched / 100
        scored.append(RetrievedTable(name=name, score=score, info=schema[name]))
    scored.sort(key=lambda t: t.score, reverse=True)

    above_threshold = [t for t in scored if t.score >= similarity_threshold]
    if above_threshold:
        return above_threshold[:top_k]

    # Nothing cleared the normal bar. If even the BEST match is very weak,
    # this probably isn't a database question at all (e.g. "hey", "thanks")
    # — return nothing so the caller can short-circuit before ever calling
    # the LLM, instead of confidently generating SQL for a random table.
    if scored and scored[0].score >= settings.schema_retrieval_min_floor:
        return scored[:1]

    return []
