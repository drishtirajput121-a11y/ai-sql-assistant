"""The table picker must honour a table the user names, even when the embeddings disagree."""

import os

os.environ.setdefault("TARGET_DATABASE_URL", "sqlite://")
os.environ.setdefault("OPENROUTER_API_KEY", "test")

import numpy as np

from app.rag import retriever
from app.rag.retriever import _name_match_length
from app.sql.schema_introspector import TableInfo


def _setup(monkeypatch, scores: dict[str, float]):
    """Fake embeddings: question vector is [1], each table's vector is [score]."""
    schema = {name: TableInfo(name=name) for name in scores}
    monkeypatch.setattr(retriever, "get_schema", lambda *a, **k: schema)
    monkeypatch.setattr(retriever, "_get_table_embeddings", lambda: {n: np.array([s]) for n, s in scores.items()})
    monkeypatch.setattr(retriever, "embed_text", lambda q: np.array([1.0]))


def test_name_match_handles_plurals_and_underscores():
    assert _name_match_length("show all orders", "orders") > 0
    assert _name_match_length("show all orders", "order_items") == 0
    assert _name_match_length("list each order item", "order_items") > 0
    assert _name_match_length("how many customers", "customers") > 0
    assert _name_match_length("every category", "categories") > 0  # ...but singular is recognised


def test_named_table_beats_a_higher_embedding_score(monkeypatch):
    # The real-world bug: embeddings rank order_items above orders for "show all orders".
    _setup(monkeypatch, {"order_items": 0.60, "orders": 0.50, "reviews": 0.05})
    result = retriever.retrieve_relevant_tables("show all orders")
    assert result[0].name == "orders"


def test_more_specific_name_wins(monkeypatch):
    _setup(monkeypatch, {"orders": 0.55, "order_items": 0.50})
    result = retriever.retrieve_relevant_tables("show every order item")
    assert result[0].name == "order_items"


def test_no_name_mentioned_falls_back_to_embeddings(monkeypatch):
    _setup(monkeypatch, {"orders": 0.20, "customers": 0.70})
    result = retriever.retrieve_relevant_tables("who spends the most")
    assert result[0].name == "customers"
