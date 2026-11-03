"""
This is the most important file in the project. Every piece of SQL the
LLM generates passes through here BEFORE it's allowed anywhere near
sql/executor.py. We deliberately do NOT ask the LLM to judge whether
its own query is safe — that's a structural check done with a real SQL
parser (sqlglot), not another AI call, because it needs to be reliable
and auditable, not "probably right."

Layers of defense here (all must pass):
1. Parses as exactly ONE statement (blocks "SELECT 1; DROP TABLE users;")
2. The statement is a SELECT/UNION of SELECTs — nothing else
3. No DML/DDL node anywhere in the tree, even nested in a subquery/CTE
4. No SELECT ... INTO (which would create a table despite "just" a SELECT)
5. A keyword-level scan for a few dangerous function names, as a second
   line of defense alongside the structural checks above
6. Every referenced table exists in the introspected schema (whitelist)
7. Every referenced column exists on one of those tables, OR is an alias
   defined earlier in the same query (e.g. "ORDER BY total_amount" where
   total_amount is a SELECT alias, not a real column)

This is still executed against a READ-ONLY database role in
sql/executor.py — defense in depth, not a replacement for that.
"""

from dataclasses import dataclass, field

import sqlglot
from sqlglot import exp

from app.sql.schema_introspector import get_all_column_names

FORBIDDEN_NODE_TYPES = (
    exp.Insert,
    exp.Update,
    exp.Delete,
    exp.Drop,
    exp.Alter,
    exp.Create,
    exp.TruncateTable,
    exp.Merge,
)

# Extra keyword-level check, in addition to the AST checks above —
# catches dangerous function calls sqlglot may parse as generic/unknown
# function nodes rather than a specific expression type.
FORBIDDEN_KEYWORDS = ("pg_sleep", "pg_read_file", "pg_ls_dir", "dblink", "copy ", "into outfile")


@dataclass
class ValidationResult:
    passed: bool
    message: str
    tables_referenced: set[str] = field(default_factory=set)


def validate_sql(
    sql: str,
    allowed_tables: set[str],
    restricted_tables: set[str] | None = None,
    restricted_columns: set[str] | None = None,
    user_role: str | None = None,
    schema: dict | None = None,
) -> ValidationResult:
    if user_role == "viewer":
        return ValidationResult(
            False, "Permission denied: Viewers have read-only access and cannot execute SQL queries."
        )

    cleaned = sql.strip().rstrip(";")
    if not cleaned:
        return ValidationResult(False, "No query was generated.")

    lowered = cleaned.lower()
    for keyword in FORBIDDEN_KEYWORDS:
        if keyword in lowered:
            return ValidationResult(False, f"Disallowed keyword detected: '{keyword.strip()}'.")

    try:
        statements = [s for s in sqlglot.parse(cleaned, read="postgres") if s is not None]
    except Exception as exc:  # sqlglot raises its own ParseError subclasses
        return ValidationResult(False, f"Query failed to parse: {exc}")

    if len(statements) != 1:
        return ValidationResult(False, "Only a single SQL statement is allowed.")

    statement = statements[0]

    if not isinstance(statement, (exp.Select, exp.Union)):
        return ValidationResult(
            False, f"Only SELECT queries are allowed (found {type(statement).__name__})."
        )

    # SELECT ... INTO creates a new table — reject even though it starts with SELECT
    if isinstance(statement, exp.Select) and statement.args.get("into"):
        return ValidationResult(False, "SELECT INTO is not allowed (it creates a table).")

    forbidden_found = statement.find_all(*FORBIDDEN_NODE_TYPES)
    first_forbidden = next(forbidden_found, None)
    if first_forbidden is not None:
        return ValidationResult(
            False, f"Disallowed operation detected: {type(first_forbidden).__name__}."
        )

    tables_referenced = {t.name for t in statement.find_all(exp.Table)}
    unknown_tables = tables_referenced - allowed_tables
    if unknown_tables:
        return ValidationResult(
            False,
            f"Query references unknown table(s): {', '.join(sorted(unknown_tables))}.",
            tables_referenced,
        )

    if restricted_tables:
        hit_tables = {t.lower() for t in tables_referenced} & {t.lower() for t in restricted_tables}
        if hit_tables:
            return ValidationResult(
                False,
                f"Access restricted: You do not have permission to access table(s): {', '.join(sorted(hit_tables))}.",
                tables_referenced,
            )

    # Column whitelist, allowing for SELECT-defined aliases used later
    # (e.g. GROUP BY / ORDER BY an alias) which aren't real columns.
    valid_columns: set[str] = set()
    if schema is not None:
        # Use the exact schema already scoped to this authenticated user/workspace.
        for table_name in tables_referenced:
            table_info = schema.get(table_name)
            if table_info is not None:
                valid_columns.update(column.name for column in table_info.columns)
    else:
        # Backwards compatibility for internal callers; API query routes should
        # always pass the scoped schema explicitly.
        for table_name in tables_referenced:
            valid_columns |= get_all_column_names(table_name)

    select_aliases = {a.alias for a in statement.find_all(exp.Alias) if a.alias}
    referenced_columns = {c.name for c in statement.find_all(exp.Column) if c.name}

    if restricted_columns:
        hit_columns = {c.lower() for c in referenced_columns} & {c.lower() for c in restricted_columns}
        if hit_columns:
            return ValidationResult(
                False,
                f"Access restricted: You do not have permission to access column(s): {', '.join(sorted(hit_columns))}.",
                tables_referenced,
            )

    unknown_columns = referenced_columns - valid_columns - select_aliases
    if unknown_columns:
        return ValidationResult(
            False,
            f"Query references unknown column(s): {', '.join(sorted(unknown_columns))}.",
            tables_referenced,
        )

    return ValidationResult(
        True,
        "No harmful operations detected. This is a read-only query.",
        tables_referenced,
    )
