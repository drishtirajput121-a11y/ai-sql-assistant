"""Speed-related behaviour: SQL cache, explanation off the critical path, warm-up locking."""

import os
import threading
import time

os.environ.setdefault("TARGET_DATABASE_URL", "postgresql+psycopg2://u:p@localhost/db")
os.environ.setdefault("OPENROUTER_API_KEY", "test")

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api import routes_explain, routes_query
from app.core import llm_client
from app.core.llm_client import _TTLCache
from app.db import models  # noqa: F401
from app.db.models import QueryHistory
from types import SimpleNamespace

from app.auth.deps import get_current_user
from app.db.session import Base, get_app_db
from app.sql import executor, generator, schema_introspector
from app.sql.generator import GenerationResult


# ───────────────────────── cache primitives ─────────────────────────

def test_ttl_cache_expires_and_evicts_oldest():
    c = _TTLCache(max_entries=2, ttl_seconds=0.05)
    c.put("a", "1"); c.put("b", "2"); c.put("c", "3")
    assert c.get("a") is None            # evicted (max 2 entries)
    assert c.get("c") == "3"
    time.sleep(0.07)
    assert c.get("c") is None            # expired


def test_ttl_cache_ignores_empty_values():
    c = _TTLCache(2, 60)
    c.put("a", "")
    assert c.get("a") is None


def test_sql_cache_key_changes_with_any_prompt_input():
    base = llm_client.sql_cache_key("q", "schema", "history", "hints")
    assert base == llm_client.sql_cache_key("q", "schema", "history", "hints")
    assert base != llm_client.sql_cache_key("q2", "schema", "history", "hints")
    assert base != llm_client.sql_cache_key("q", "schema2", "history", "hints")
    assert base != llm_client.sql_cache_key("q", "schema", "history2", "hints")  # follow-ups differ
    assert base != llm_client.sql_cache_key("q", "schema", "history", "hints2")


# ───────────────────────── generator uses the cache ─────────────────────────

def _fake_retrieval(monkeypatch):
    from app.rag.lexical import LexicalMatch
    from app.rag.retriever import RetrievedTable
    from app.sql.schema_introspector import ColumnInfo, TableInfo

    info = TableInfo(name="orders", columns=[ColumnInfo(name="order_id", type="INTEGER")])
    monkeypatch.setattr(generator, "retrieve_with_hints", lambda q: ([RetrievedTable("orders", 0.9, info)], LexicalMatch()))
    monkeypatch.setattr(generator, "get_schema", lambda: {"orders": info})


def test_generator_skips_llm_when_sql_is_cached(monkeypatch):
    _fake_retrieval(monkeypatch)
    calls = []
    monkeypatch.setattr(llm_client, "generate_sql", lambda **kw: calls.append(1) or "SELECT * FROM orders")

    first = generator.generate_sql_for_question("show all orders", "s-cache-1")
    assert calls == [1] and not first.from_cache

    llm_client.cache_sql(first.cache_key, first.sql)   # what the route does after a successful run
    second = generator.generate_sql_for_question("show all orders", "s-cache-1")
    assert calls == [1]                                # no second LLM call
    assert second.from_cache and second.sql == "SELECT * FROM orders"

    llm_client.drop_cached_sql(first.cache_key)        # what the route does after a failure
    third = generator.generate_sql_for_question("show all orders", "s-cache-1")
    assert calls == [1, 1] and not third.from_cache


# ───────────────────────── route + explain endpoint ─────────────────────────

@pytest.fixture()
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False)

    def override_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app = FastAPI()
    app.include_router(routes_query.router)
    app.include_router(routes_explain.router)
    app.dependency_overrides[get_app_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id="test-user")  # logged in

    fake_schema = {
        "orders": schema_introspector.TableInfo(
            name="orders",
            columns=[
                schema_introspector.ColumnInfo(name="order_id", type="INTEGER"),
                schema_introspector.ColumnInfo(name="amount", type="NUMERIC"),
            ],
        )
    }
    # (no real Postgres in tests: the validator reads column names from the cached schema)
    monkeypatch.setattr(schema_introspector, "_schema_cache", fake_schema)
    monkeypatch.setattr(schema_introspector, "get_all_table_names", lambda: ["orders"])
    monkeypatch.setattr(
        executor, "execute_query",
        lambda sql, max_rows=None: (["order_id", "amount"], [{"order_id": 1, "amount": 10.0}, {"order_id": 2, "amount": 20.0}], 3.0),
    )
    monkeypatch.setattr(
        generator, "generate_sql_for_question",
        lambda q, s: GenerationResult(sql="SELECT * FROM orders", tables_used=["orders"], schema_context="ctx", cache_key="k-route"),
    )
    llm_client._sql_cache.drop("k-route")
    llm_client._explain_cache.drop("SELECT * FROM orders")
    return TestClient(app), Session


def test_query_never_waits_for_an_explanation_llm_call(client, monkeypatch):
    c, Session = client

    def boom(*a, **k):
        raise AssertionError("explain_query must not run inside /api/query")

    monkeypatch.setattr(llm_client, "explain_query", boom)
    r = c.post("/api/query", json={"message": "show all orders", "session_id": "s1"})
    assert r.status_code == 200
    body = r.json()
    assert body["explanation"] == ""            # filled in later by /api/explain
    assert body["rows"] and body["history_id"]

    # a query that ran fine is remembered for next time
    assert llm_client.get_cached_sql("k-route") == "SELECT * FROM orders"


def test_failed_query_is_not_cached(client, monkeypatch):
    c, _ = client
    llm_client.cache_sql("k-route", "SELECT * FROM orders")
    monkeypatch.setattr(
        generator, "generate_sql_for_question",
        lambda q, s: GenerationResult(sql="DROP TABLE orders", tables_used=[], schema_context="ctx", cache_key="k-route"),
    )
    r = c.post("/api/query", json={"message": "x", "session_id": "s2"})
    assert r.json()["validation"]["passed"] is False
    assert llm_client.get_cached_sql("k-route") is None


def test_explain_endpoint_returns_saves_to_history_and_caches(client, monkeypatch):
    c, Session = client
    asked = []
    monkeypatch.setattr(llm_client, "_ask", lambda *a, **k: asked.append(1) or "Lists every order.")

    qid = c.post("/api/query", json={"message": "show all orders", "session_id": "s3"}).json()["history_id"]

    r = c.post("/api/explain", json={"sql": "SELECT * FROM orders", "history_id": qid})
    assert r.status_code == 200 and r.json() == {"explanation": "Lists every order."}
    with Session() as db:
        assert db.get(QueryHistory, qid).explanation == "Lists every order."

    c.post("/api/explain", json={"sql": "SELECT * FROM orders"})
    assert len(asked) == 1                      # second explanation came from the cache


def test_explain_rejects_empty_and_oversized_sql(client):
    c, _ = client
    assert c.post("/api/explain", json={"sql": ""}).status_code == 422
    assert c.post("/api/explain", json={"sql": "x" * 5001}).status_code == 422


# ───────────────────────── embeddings: one load only ─────────────────────────

def test_model_loads_once_even_with_concurrent_callers(monkeypatch):
    import sys
    import types

    from app.rag import embeddings

    loads = []

    class FakeModel:
        def __init__(self, name):
            time.sleep(0.05)               # a slow load, so threads overlap
            loads.append(name)

    fake_module = types.SimpleNamespace(SentenceTransformer=FakeModel)
    monkeypatch.setitem(sys.modules, "sentence_transformers", fake_module)
    monkeypatch.setattr(embeddings, "_model", None)

    threads = [threading.Thread(target=embeddings._get_model) for _ in range(6)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert len(loads) == 1
