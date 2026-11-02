"""Tests for the "delete it and the rows that depend on it" planner. Needs no database.
Run from backend/:  pytest tests/test_cascade.py -q
(Importing app.sql.cascade pulls in app.config, so dummy env values are set first.)"""
import os
os.environ.setdefault("TARGET_DATABASE_URL", "postgresql://u:p@localhost/db")
os.environ.setdefault("OPENROUTER_API_KEY", "test")

from types import SimpleNamespace as NS
import pytest
from app.sql import cascade


def col(name, ref=None):
    return NS(name=name, foreign_key_ref=ref)


SCHEMA = {
    "orders": NS(columns=[col("order_id")]),
    "order_items": NS(columns=[col("item_id"), col("order_id", "orders.order_id")]),
    "payments": NS(columns=[col("payment_id"), col("order_id", "orders.order_id")]),
    "refunds": NS(columns=[col("refund_id"), col("payment_id", "payments.payment_id")]),
    "employees": NS(columns=[col("emp_id"), col("manager_id", "employees.emp_id")]),
}


@pytest.fixture(autouse=True)
def fake_schema(monkeypatch):
    monkeypatch.setattr(cascade, "get_schema", lambda: SCHEMA)


def test_dependents_found_and_grandchildren_deleted_first():
    steps = cascade.plan_cascade("orders", "orders", "order_id = 1")
    tables = [s.table for s in steps]
    assert set(tables) == {"order_items", "payments", "refunds"}
    assert tables.index("refunds") < tables.index("payments")
    assert all("order_id = 1" in s.delete_sql for s in steps)


def test_no_dependents_means_no_cascade_offer():
    assert cascade.plan_cascade("order_items", "order_items", "item_id = 1") is None


def test_self_reference_is_refused():
    assert cascade.plan_cascade("employees", "employees", "emp_id = 1") is None


def test_delete_all_rows_has_no_where():
    steps = cascade.plan_cascade("orders", "orders", None)
    assert all("WHERE order_id" not in s.delete_sql.split("IN (")[1] for s in steps if s.table == "order_items")
