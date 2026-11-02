"""
Chart selection: Bar, Line or Table — nothing else.

The user's default (Settings -> Default Chart Type) decides which one is used,
as long as the data can actually be charted:

  * default "table"  -> always a table (the UI still lets the user flip to a chart)
  * default "bar"    -> bar chart, unless there are too many bars to read
  * default "line"   -> line chart, unless there are too many points

If the result can't be charted at all (no numeric column, a single row, no rows)
the answer is "table" with a reason. x_key / y_key are returned whenever a chart
is possible, even when the type is "table", so the frontend can offer a
Bar / Line / Table switcher on every chartable result.
"""

import datetime
import decimal
from dataclasses import dataclass

SUPPORTED_TYPES = ("bar", "line", "table")
DEFAULT_TYPE = "bar"

MAX_BAR_POINTS = 50     # beyond this a bar chart is unreadable
MAX_LINE_POINTS = 500


@dataclass
class ChartChoice:
    chart_type: str  # "bar" | "line" | "table"
    x_key: str | None
    y_key: str | None
    reason: str


def _is_numeric(value) -> bool:
    # Postgres SUM()/AVG() on numeric columns come back as Decimal, not float.
    return isinstance(value, (int, float, decimal.Decimal)) and not isinstance(value, bool)


def _first_value(rows: list[dict], column: str, scan: int = 50):
    """First non-null value in a column (the very first row may contain a NULL)."""
    for row in rows[:scan]:
        if row.get(column) is not None:
            return row[column]
    return None


def _looks_like_date(column: str, value) -> bool:
    if isinstance(value, (datetime.date, datetime.datetime)):
        return True
    hints = ("date", "time", "created_at", "updated_at", "_at", "month", "year")
    return any(h in column.lower() for h in hints)


def _is_id_like(column: str) -> bool:
    c = column.lower()
    return c == "id" or c.endswith("_id")


def pick_axes(columns: list[str], rows: list[dict]) -> tuple[str, str] | None:
    """(x_key, y_key) if the result can be plotted, else None."""
    numeric, other = [], []
    for col in columns:
        (numeric if _is_numeric(_first_value(rows, col)) else other).append(col)

    if not numeric:
        return None

    # Prefer a real measure (total, count, price...) over an id column for the Y axis.
    measures = [c for c in numeric if not _is_id_like(c)] or numeric

    if other:
        dates = [c for c in other if _looks_like_date(c, _first_value(rows, c))]
        return (dates or other)[0], measures[0]

    if len(numeric) >= 2:  # all numeric: first column on X, a measure on Y
        y = next((c for c in measures if c != numeric[0]), numeric[1])
        return numeric[0], y
    return None


def select_chart(
    columns: list[str], rows: list[dict], sql: str = "", preferred: str = DEFAULT_TYPE
) -> ChartChoice:
    if preferred not in SUPPORTED_TYPES:
        preferred = DEFAULT_TYPE

    if not rows or not columns:
        return ChartChoice("table", None, None, "No rows to visualize.")
    if len(rows) < 2:
        return ChartChoice("table", None, None, "Only one row — there is nothing to chart.")

    axes = pick_axes(columns, rows)
    if axes is None:
        return ChartChoice("table", None, None, "No numeric column to plot, so this is shown as a table.")
    x, y = axes

    if preferred == "table":
        return ChartChoice("table", x, y, "Your default is Table only (Settings). Use the switcher to see a chart.")
    if preferred == "bar" and len(rows) > MAX_BAR_POINTS:
        return ChartChoice(
            "table", x, y,
            f"{len(rows)} rows is too many for a readable bar chart, so the table is shown. You can still switch to Line.",
        )
    if preferred == "line" and len(rows) > MAX_LINE_POINTS:
        return ChartChoice("table", x, y, f"{len(rows)} rows is too many for a readable line chart.")

    return ChartChoice(preferred, x, y, f"A {preferred} chart of '{y}' by '{x}' (your default in Settings).")
