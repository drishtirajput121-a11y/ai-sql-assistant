"""Small, dependency-free helpers for reading generated SQL."""

import re


def tables_in_sql(sql: str, table_names) -> list[str]:
    """Which known tables does this SQL actually use, in order of appearance?

    This is what "Tables used" shows — NOT the tables retrieval happened to pick
    (those can differ, e.g. retrieval said `customers` while the SQL used `orders`).
    String literals and comments are ignored so 'orders' inside a value doesn't count.
    """
    cleaned = re.sub(r"'(?:[^']|'')*'", "''", sql)
    cleaned = re.sub(r"--[^\n]*", "", cleaned)
    found = []
    for name in table_names:
        m = re.search(rf"(?<!\w){re.escape(name)}(?!\w)", cleaned, re.IGNORECASE)
        if m:
            found.append((m.start(), name))
    return [name for _, name in sorted(found)]
