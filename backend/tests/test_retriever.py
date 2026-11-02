"""Table picking: a table the user names wins, typos are tolerated, and small schemas never lose a table."""

import os

os.environ.setdefault("TARGET_DATABASE_URL", "sqlite://")
os.environ.setdefault("OPENROUTER_API_KEY", "test")

from app.rag import retriever
from app.sql.schema_introspector import ColumnInfo, TableInfo


def _schema(*names):
    return {n: TableInfo(name=n, columns=[ColumnInfo(name=f"{n}_id", type="INTEGER")]) for n in names}


def _use(monkeypatch, schema):
    monkeypatch.setattr(retriever, "get_schema", lambda *a, **k: schema)


def test_named_table_beats_a_similarly_named_child_table(monkeypatch):
    _use(monkeypatch, _schema("order_items", "orders", "reviews"))
    tables, _ = retriever.retrieve_with_hints("show all orders")
    assert tables[0].name == "orders"


def test_typo_still_finds_the_table(monkeypatch):
    _use(monkeypatch, _schema("customers", "orders"))
    tables, hints = retriever.retrieve_with_hints("show me all ordersa")
    assert tables[0].name == "orders"
    assert ("ordersa", "orders") in hints.corrections


def test_small_schema_never_short_circuits_on_a_question_without_table_names(monkeypatch):
    _use(monkeypatch, _schema("customers", "orders"))
    tables, _ = retriever.retrieve_with_hints("who spends the most?")
    assert tables  # the LLM still gets the (whole) schema


def test_large_schema_with_no_match_is_treated_as_not_a_database_question(monkeypatch):
    names = [f"table_{c}" for c in "abcdefghijklmnopqrst"]  # 20 > schema_full_context_max_tables
    _use(monkeypatch, _schema(*names))
    tables, _ = retriever.retrieve_with_hints("hello there")
    assert tables == []
