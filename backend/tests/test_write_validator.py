"""
Tests for the write-path SQL checks. They don't need Postgres or an LLM key —
the schema lookup is faked. Run from the backend/ folder:   pytest tests/ -q

NOTE: these need the backend dependencies installed (sqlglot etc.) and a .env
(app.config requires TARGET_DATABASE_URL and OPENROUTER_API_KEY to be set; dummy
values are fine for tests).
"""
import os

os.environ.setdefault("TARGET_DATABASE_URL", "postgresql://u:p@localhost/db")
os.environ.setdefault("OPENROUTER_API_KEY", "test")

import pytest

from app.sql import write_validator as wv

TABLES = {"orders", "customers"}
COLUMNS = {
    "orders": {"order_id", "customer_id", "amount", "order_date"},
    "customers": {"customer_id", "name", "email", "created_at"},
}


@pytest.fixture(autouse=True)
def fake_schema(monkeypatch):
    monkeypatch.setattr(wv, "get_all_column_names", lambda t: COLUMNS.get(t, set()))


# ---- classification ----
@pytest.mark.parametrize("sql", [
    "DELETE FROM orders", "delete from orders where amount > 5;",
    "UPDATE orders SET amount = 0 WHERE order_id = 1",
    "INSERT INTO customers (name, email) VALUES ('a', 'a@x.com')",
])
def test_classifies_dml_as_write(sql):
    assert wv.classify_sql(sql) == "write"


@pytest.mark.parametrize("sql", [
    "SELECT * FROM orders", "DROP TABLE orders", "TRUNCATE orders",
    "DELETE FROM orders; DROP TABLE customers",   # multi-statement -> read path -> rejected there
    "not sql at all (((",
])
def test_everything_else_is_read_path(sql):
    assert wv.classify_sql(sql) == "read"


# ---- valid statements ----
def test_delete_with_where():
    r = wv.validate_write_sql("DELETE FROM orders WHERE amount > 100", TABLES)
    assert r.passed and r.statement_type == "DELETE" and r.tables == ["orders"]
    assert r.affects_all_rows is False


@pytest.mark.parametrize("sql", ["DELETE FROM orders", "DELETE FROM orders WHERE 1=1", "DELETE FROM orders WHERE TRUE"])
def test_flags_statements_that_hit_every_row(sql):
    r = wv.validate_write_sql(sql, TABLES)
    assert r.passed and r.affects_all_rows is True


def test_update_and_insert_pass():
    assert wv.validate_write_sql("UPDATE orders SET amount = 0 WHERE order_id = 1", TABLES).passed
    r = wv.validate_write_sql("INSERT INTO customers (name, email) VALUES ('a','a@x.com'),('b','b@x.com')", TABLES)
    assert r.passed and r.statement_type == "INSERT" and r.affects_all_rows is False


# ---- rejections ----
@pytest.mark.parametrize("sql", [
    "DROP TABLE orders",
    "TRUNCATE TABLE orders",
    "ALTER TABLE orders ADD COLUMN x int",
    "DELETE FROM orders; DROP TABLE customers",
    "SELECT * FROM orders",
    "DELETE FROM secrets",                                        # unknown table
    "UPDATE orders SET not_a_column = 1 WHERE order_id = 1",      # unknown column
    "INSERT INTO customers (name, bogus) VALUES ('a', 'b')",      # unknown insert column
    "WITH d AS (DELETE FROM orders RETURNING *) INSERT INTO customers (name) SELECT 'x' FROM d",  # hidden 2nd DML
    "",
])
def test_rejects(sql):
    assert wv.validate_write_sql(sql, TABLES).passed is False
