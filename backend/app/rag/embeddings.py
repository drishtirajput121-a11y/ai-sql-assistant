"""
Generates embeddings for each table's schema description, so the
retriever can find which tables are relevant to a given question
without sending the ENTIRE schema into every LLM prompt.

We use a local model (sentence-transformers) instead of a paid
embeddings API:
- No extra API key needed, no per-call cost
- Runs offline, fast enough for a handful of tables
- Good enough quality for short schema descriptions — you don't need
  a frontier embedding model to tell "orders" apart from "reviews"

If you'd rather use a hosted embeddings API (e.g. for a larger, real
production schema), swap the internals of `embed_texts()` below —
nothing else in the RAG pipeline needs to change.
"""

from functools import lru_cache
import numpy as np

_MODEL_NAME = "all-MiniLM-L6-v2"  # small, fast, good enough for schema text


@lru_cache(maxsize=1)
def _get_model():
    # Imported lazily so the rest of the app doesn't pay the import cost
    # (and doesn't need the model downloaded) unless RAG is actually used.
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(_MODEL_NAME)


def embed_texts(texts: list[str]) -> np.ndarray:
    """Returns an (n, d) array of embeddings, one row per input text."""
    model = _get_model()
    return model.encode(texts, convert_to_numpy=True, normalize_embeddings=True)


def embed_text(text: str) -> np.ndarray:
    """Convenience wrapper for a single string."""
    return embed_texts([text])[0]
