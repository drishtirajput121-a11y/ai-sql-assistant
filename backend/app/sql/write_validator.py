"""
Validation for the OPTIONAL write path (INSERT / UPDATE / DELETE).

This is deliberately a different module from sql/validator.py: that file's job
is to guarantee a query is a read-only SELECT, and it must stay that way. The
write path never runs anything on its own — a statement only reaches the
database after (1) passing these checks, (2) being shown to the user, and
(3) the user clicking "Yes".

Checks (all must pass):
1. Exactly ONE statement (blocks "DELETE ...; DROP TABLE ...").
2. That statement is INSERT, UPDATE or DELETE — nothing else.
3. No DDL / MERGE / TRUNCATE anywhere inside it, and no second DML hidden in a
   CTE or subquery (e.g. WITH x AS (DELETE ...) INSERT ...).
4. Dangerous function / keyword scan (same list the read validator uses).
5. Every table exists in the introspected schema (whitelist).
6. Every column exists on those tables (or is a local alias).
"""

from dataclasses import dataclass, field
from typing import Optional

import sqlglot
from sqlglot import exp

from app.sql.schema_introspector import get_all_column_names
from app.sql.validator import FORBIDDEN_KEYWORDS

WRITE_TYPES = (exp.Insert, exp.Update, exp.Delete)

# DDL and friends must never appear inside a write statement.
FORBIDDEN_INSIDE_WRITE = (exp.Drop, exp.Alter, exp.Create, exp.TruncateTable, exp.Merge)


@dataclass
class WriteValidation:
    passed: bool
    message: str
    statement: Optional[exp.Expression] = None
    statement_type: str = ""          # "INSERT" | "UPDATE" | "DELETE"
    tables: list[str] = field(default_factory=list)
    affects_all_rows: bool = False    # UPDATE/DELETE with no (or an always-true) WHERE


def _parse(sql: str) -> list[exp.Expression]:
    cleaned = sql.strip().rstrip(";")
    return [s for s in sqlglot.parse(cleaned, read="postgres") if s is not None]


def classify_sql(sql: str) -> str:
    """"write" only when the SQL is exactly one INSERT/UPDATE/DELETE.

    Anything else — including multi-statement input and DDL — is "read", which
    sends it through the strict SELECT-only validator that will reject it.
    """
    try:
        statements = _parse(sql)
    except Exception:
        return "read"
    if len(statements) == 1 and isinstance(statements[0], WRITE_TYPES):
        return "write"
    return "read"


def _is_trivially_true(condition: exp.Expression) -> bool:
    """WHERE TRUE / WHERE 1=1 filter nothing, so treat them as 'all rows'."""
    if isinstance(condition, exp.Boolean):
        return bool(condition.this)
    if isinstance(condition, exp.EQ):
        left, right = condition.left, condition.right
        return isinstance(left, exp.Literal) and isinstance(right, exp.Literal) and left == right
    return False


def validate_write_sql(
    sql: str,
    allowed_tables: set[str],
    schema: dict | None = None,
    restricted_tables: set[str] | None = None,
    restricted_columns: set[str] | None = None,
) -> WriteValidation:
    cleaned = sql.strip().rstrip(";")
    if not cleaned:
        return WriteValidation(False, "No statement was generated.")

    lowered = cleaned.lower()
    for keyword in FORBIDDEN_KEYWORDS:
        if keyword in lowered:
            return WriteValidation(False, f"Disallowed keyword detected: '{keyword.strip()}'.")

    try:
        statements = _parse(sql)
    except Exception as exc:
        return WriteValidation(False, f"Statement failed to parse: {exc}")

    if len(statements) != 1:
        return WriteValidation(False, "Only a single SQL statement is allowed.")

    statement = statements[0]
    if not isinstance(statement, WRITE_TYPES):
        return WriteValidation(
            False, f"Only INSERT, UPDATE or DELETE can be confirmed (found {type(statement).__name__})."
        )

    forbidden = next(statement.find_all(*FORBIDDEN_INSIDE_WRITE), None)
    if forbidden is not None:
        return WriteValidation(False, f"Disallowed operation detected: {type(forbidden).__name__}.")

    dml_nodes = list(statement.find_all(*WRITE_TYPES))
    if len(dml_nodes) != 1:
        return WriteValidation(False, "Nested or multiple data-changing operations are not allowed.")

    tables = {t.name for t in statement.find_all(exp.Table)}
    unknown_tables = tables - allowed_tables
    if unknown_tables:
        return WriteValidation(
            False, f"Statement references unknown table(s): {', '.join(sorted(unknown_tables))}."
        )

    if restricted_tables:
        hit_tables = {t.lower() for t in tables} & {t.lower() for t in restricted_tables}
        if hit_tables:
            return WriteValidation(
                False,
                f"Access restricted: You do not have permission to modify table(s): {', '.join(sorted(hit_tables))}.",
            )

    valid_columns: set[str] = set()
    if schema is not None:
        for table_name in tables:
            table_info = schema.get(table_name)
            if table_info is not None:
                valid_columns.update(column.name for column in table_info.columns)
    else:
        # Backwards compatibility for internal callers. API routes pass scoped schema.
        for table_name in tables:
            valid_columns |= get_all_column_names(table_name)

    referenced = {c.name for c in statement.find_all(exp.Column) if c.name}
    # INSERT INTO t (a, b) ...  — the column list is plain identifiers, not Column nodes.
    if isinstance(statement, exp.Insert) and isinstance(statement.this, exp.Schema):
        referenced |= {i.name for i in statement.this.expressions if getattr(i, "name", None)}
    aliases = {a.alias for a in statement.find_all(exp.Alias) if a.alias}

    if restricted_columns:
        hit_columns = {c.lower() for c in referenced} & {c.lower() for c in restricted_columns}
        if hit_columns:
            return WriteValidation(
                False,
                f"Access restricted: You do not have permission to modify column(s): {', '.join(sorted(hit_columns))}.",
            )

    unknown_columns = referenced - valid_columns - aliases
    if unknown_columns:
        return WriteValidation(
            False, f"Statement references unknown column(s): {', '.join(sorted(unknown_columns))}."
        )

    affects_all = False
    if isinstance(statement, (exp.Update, exp.Delete)):
        where = statement.args.get("where")
        affects_all = where is None or _is_trivially_true(where.this)

    return WriteValidation(
        passed=True,
        message="Passed safety checks. It has NOT been run — it needs your confirmation.",
        statement=statement,
        statement_type=type(statement).__name__.upper(),
        tables=sorted(tables),
        affects_all_rows=affects_all,
    )


def estimate_affected_rows(statement: exp.Expression) -> Optional[int]:
    """Best-effort 'this will touch N rows' number for the warning dialog.

    Runs a COUNT(*) through the READ-ONLY connection, so even this preview
    can't change anything. Returns None whenever it can't be worked out
    (joins, USING/FROM, parse quirks, DB errors) — the UI then says
    "unknown" rather than guessing.
    """
    # Imported here so unit tests of the pure validation above don't need a DB.
    from app.sql import executor

    try:
        if isinstance(statement, (exp.Update, exp.Delete)):
            if statement.args.get("using") or statement.args.get("from"):
                return None
            table = statement.this
            if not isinstance(table, exp.Table):
                return None
            query = exp.select(exp.Count(this=exp.Star())).from_(table.copy())
            where = statement.args.get("where")
            if where is not None:
                query = query.where(where.this.copy())
            _, rows, _ = executor.execute_query(query.sql(dialect="postgres"))
            return int(next(iter(rows[0].values())))

        if isinstance(statement, exp.Insert):
            values = statement.expression
            if isinstance(values, exp.Values):
                return len(values.expressions)
    except Exception:
        return None
    return None
