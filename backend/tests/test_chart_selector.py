"""Bar / Line / Table selection. Pure Python — no database or API key needed.
Run from backend/:  pytest tests/test_chart_selector.py -q"""
import datetime
import decimal

import pytest

from app.viz.chart_selector import select_chart

D = decimal.Decimal
CATS = [{"category": c, "total": D("10.5") + i} for i, c in enumerate("ABCDE")]  # SUM() gives Decimal


@pytest.mark.parametrize("pref", ["bar", "line", "table"])
def test_user_default_is_respected_and_keys_kept_for_the_switcher(pref):
    r = select_chart(["category", "total"], CATS, preferred=pref)
    assert r.chart_type == pref
    assert (r.x_key, r.y_key) == ("category", "total")  # present even for "table"


def test_only_three_types_exist_unknown_falls_back_to_bar():
    assert select_chart(["category", "total"], CATS, preferred="scatter").chart_type == "bar"


def test_nothing_to_chart_means_table_without_keys():
    assert select_chart([], [], preferred="bar").chart_type == "table"
    assert select_chart(["n"], [{"n": 5}], preferred="bar").chart_type == "table"  # one row
    r = select_chart(["a", "b"], [{"a": "x", "b": "y"}, {"a": "z", "b": "w"}])    # no numbers
    assert r.chart_type == "table" and r.x_key is None


def test_too_many_bars_falls_back_to_table_but_line_still_possible():
    big = [{"c": f"k{i}", "v": i} for i in range(80)]
    r = select_chart(["c", "v"], big, preferred="bar")
    assert r.chart_type == "table" and r.x_key == "c"
    assert select_chart(["c", "v"], big, preferred="line").chart_type == "line"


def test_null_in_first_row_does_not_hide_a_numeric_column():
    rows = [{"c": "a", "v": None}, {"c": "b", "v": 3}, {"c": "d", "v": 4}]
    assert select_chart(["c", "v"], rows).y_key == "v"


def test_measure_beats_id_column_and_dates_become_x():
    rows = [{"customer_id": 1, "name": "a", "total_spent": 9.5}, {"customer_id": 2, "name": "b", "total_spent": 3.0}]
    r = select_chart(["customer_id", "name", "total_spent"], rows)
    assert (r.x_key, r.y_key) == ("name", "total_spent")
    rows = [{"order_date": datetime.date(2026, 1, 1), "amount": 5}, {"order_date": datetime.date(2026, 1, 2), "amount": 7}]
    assert select_chart(["order_date", "amount"], rows, preferred="line").x_key == "order_date"
