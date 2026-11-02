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

import threading
from functools import lru_cache
import numpy as np

_MODEL_NAME = "all-MiniLM-L6-v2"  # small, fast, good enough for schema text


_model = None
_model_lock = threading.Lock()


def _get_model():
    # Imported lazily so the rest of the app doesn't pay the import cost
    # (and doesn't need the model downloaded) unless RAG is actually used.
    # The lock matters now that the model is warmed up on a background thread at
    # startup: a request arriving mid-warm-up must WAIT for it, not load a second copy.
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                from sentence_transformers import SentenceTransformer

                _model = SentenceTransformer(_MODEL_NAME)
    return _model


def embed_texts(texts: list[str]) -> np.ndarray:
    """Returns an (n, d) array of embeddings, one row per input text."""
    model = _get_model()
    return model.encode(texts, convert_to_numpy=True, normalize_embeddings=True)


@lru_cache(maxsize=512)
def _embed_one(text: str) -> np.ndarray:
    vec = embed_texts([text])[0]
    vec.setflags(write=False)  # shared between callers via the cache
    return vec


def embed_text(text: str) -> np.ndarray:
    """Convenience wrapper for a single string. Repeated questions are served from a cache."""
    return _embed_one(text)
