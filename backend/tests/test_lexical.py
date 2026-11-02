"""Name matching + SQL table detection. Pure Python (no database, API key or model).
Uses your REAL seed schema, so it breaks if retrieval stops handling typos.
Run from backend/:  pytest tests/test_lexical.py -q"""
import pathlib
import re
from types import SimpleNamespace as NS

import pytest

from app.rag.lexical import match_schema, similarity
from app.sql.sql_text import tables_in_sql

SEED = pathlib.Path(__file__).resolve().parent.parent / "seed" / "01_schema_and_seed_data.sql"


def load_schema():
    """{table: NS(columns=[NS(name=...)])} parsed from the seed's CREATE TABLE blocks."""
    schema = {}
    for m in re.finditer(r"CREATE TABLE (\w+)\s*\((.*?)\n\);", SEED.read_text(), re.S | re.I):
        cols = []
        for line in m.group(2).splitlines():
            first = line.strip().split(" ")[0].strip(",")
            if first and first.upper() not in {"PRIMARY", "FOREIGN", "UNIQUE", "CONSTRAINT", "CHECK"} and re.fullmatch(r"\w+", first):
                cols.append(NS(name=first))
        schema[m.group(1)] = NS(columns=cols)
    return schema


SCHEMA = load_schema()


def best(question):
    scores = match_schema(question, SCHEMA).table_scores
    return max(scores, key=scores.get)


def test_schema_was_parsed():
    assert {"orders", "order_items", "customers"} <= set(SCHEMA)


@pytest.mark.parametrize("question,table", [
    ("hey can you show me all ordersa", "orders"),         # the exact question from the bug report
    ("show me all orders", "orders"),
    ("list all custmers", "customers"),
    ("show all prodcts", "products"),
    ("show every customer", "customers"),
    ("show all order items", "order_items"),               # the child table, when asked for explicitly
    ("show the shipping addresses", "shipping_addresses"),
    ("show all payments", "payments"),
])
def test_the_named_table_wins(question, table):
    assert best(question) == table


def test_orders_beats_order_items_for_orders():
    s = match_schema("show me all ordersa", SCHEMA)
    assert s.table_scores["orders"] > s.table_scores["order_items"] + 0.4
    assert s.mentioned[0] == "orders" and ("ordersa", "orders") in s.corrections


def test_plural_is_not_reported_as_a_typo():
    assert match_schema("show all customer", SCHEMA).corrections == []


def test_small_talk_matches_nothing():
    s = match_schema("hey thanks, that was great", SCHEMA)
    assert s.mentioned == [] and max(s.table_scores.values()) < 0.5


def test_short_words_do_not_fuzzy_match():
    assert similarity("all", "ball") == 0.0 and similarity("order", "orders") > 0.9


def test_tables_used_comes_from_the_sql_not_from_retrieval():
    names = list(SCHEMA)
    assert tables_in_sql("SELECT * FROM orders WHERE order_id = 1", names) == ["orders"]
    assert tables_in_sql("SELECT * FROM order_items", names) == ["order_items"]
    sql = "SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.customer_id"
    assert tables_in_sql(sql, names) == ["customers", "orders"]
    assert tables_in_sql("SELECT * FROM products WHERE name = 'orders'", names) == ["products"]  # literal ignored
