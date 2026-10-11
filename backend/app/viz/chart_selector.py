"""
Deterministic, rule-based chart selection for the MVP — fast, free, and
predictable. This is intentionally NOT an LLM call for every single
query (that would add latency/cost to every request for something a
handful of if-statements handles well).

For the "AI reasoning" version described in the project pitch — where
the LLM explains WHY it picked a chart — call
core/llm_client.suggest_chart() from the query route and use its output
instead of (or as a fallback alongside) this heuristic. Keeping both
means you can demo the fast path normally and flip on the AI-explained
path for the write-up/viva.
"""

from dataclasses import dataclass


@dataclass
class ChartChoice:
    chart_type: str  # "bar" | "line" | "scatter" | "table"
    x_key: str | None
    y_key: str | None
    reason: str


def _is_numeric(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _looks_like_date(key: str, value) -> bool:
    date_hints = ("date", "time", "created_at", "updated_at", "_at")
    return any(hint in key.lower() for hint in date_hints)


def select_chart(columns: list[str], rows: list[dict], sql: str = "") -> ChartChoice:
    if not rows or not columns:
        return ChartChoice("table", None, None, "No rows to visualize.")

    sample = rows[0]
    numeric_cols = [c for c in columns if _is_numeric(sample.get(c))]
    non_numeric_cols = [c for c in columns if c not in numeric_cols]
    date_cols = [c for c in non_numeric_cols if _looks_like_date(c, sample.get(c))]

    # Time series: a date-like column + at least one numeric column -> line chart
    if date_cols and numeric_cols:
        return ChartChoice(
            "line", date_cols[0], numeric_cols[0],
            f"'{date_cols[0]}' looks like a time column, so trends over time are shown as a line chart.",
        )

    # Two numeric columns, no obvious category -> scatter
    if len(numeric_cols) >= 2 and not non_numeric_cols:
        return ChartChoice(
            "scatter", numeric_cols[0], numeric_cols[1],
            f"Both '{numeric_cols[0]}' and '{numeric_cols[1]}' are numeric, so a scatter plot shows their relationship.",
        )

    # One category-like column + one numeric column, few enough rows -> bar chart
    if non_numeric_cols and numeric_cols and len(rows) <= 25:
        return ChartChoice(
            "bar", non_numeric_cols[0], numeric_cols[0],
            f"'{non_numeric_cols[0]}' is a category and '{numeric_cols[0]}' is a measure, so a bar chart compares them.",
        )

    # Fallback: too many rows or no clear numeric measure -> just show the table
    return ChartChoice("table", None, None, "This result is best read as a table.")
