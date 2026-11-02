"""
"Delete this row AND the rows that depend on it."

When a user-confirmed DELETE is refused by Postgres because other tables still
reference the row (foreign key violation), we offer to remove those dependent
rows too. The plan is derived ONLY from the database's real foreign keys
(schema_introspector) plus the original, already-validated DELETE's WHERE
clause — the LLM and the browser have no say in what gets deleted.

For  DELETE FROM orders WHERE order_id = 1  with order_items -> orders and
payments -> orders, the steps are (deepest dependents first, original last):

  DELETE FROM "order_items" WHERE "order_id" IN (SELECT "order_id" FROM orders WHERE order_id = 1)
  DELETE FROM "payments"    WHERE "order_id" IN (SELECT "order_id" FROM orders WHERE order_id = 1)
  DELETE FROM orders WHERE order_id = 1                                  <- the original

Refuses (returns None) when it can't do this safely: circular / self-referencing
tables, DELETE ... USING, or nothing actually depends on the table.
Limitation: only single-column foreign keys are followed.
"""

from dataclasses import dataclass
from typing import Optional

from app.sql.schema_introspector import get_schema


@dataclass
class CascadeStep:
    table: str
    delete_sql: str
    count_sql: str  # SELECT COUNT(*) of the rows this step would remove (for the preview)


def _q(identifier: str) -> str:
    """Quote an identifier taken from the database catalog."""
    return '"' + identifier.replace('"', '""') + '"'


def _children(parent_table: str) -> list[tuple[str, str, str]]:
    """[(child_table, child_column, parent_column)] for every FK that points at parent_table."""
    found = []
    for table_name, info in get_schema().items():
        for col in info.columns:
            if col.foreign_key_ref:
                ref_table, _, ref_col = col.foreign_key_ref.partition(".")
                if ref_table == parent_table:
                    found.append((table_name, col.name, ref_col))
    return found


def plan_cascade(
    root_table: str, root_table_sql: str, root_cond_sql: Optional[str]
) -> Optional[list[CascadeStep]]:
    """Pure string planning. root_table_sql / root_cond_sql come from the validated
    original statement (e.g. 'orders' and 'order_id = 1')."""
    steps: list[CascadeStep] = []

    def select_keys(table_sql: str, cond_sql: Optional[str], key_col: str) -> str:
        sql = f"SELECT {_q(key_col)} FROM {table_sql}"
        return sql + (f" WHERE {cond_sql}" if cond_sql else "")

    def visit(table: str, table_sql: str, cond_sql: Optional[str], path: frozenset) -> bool:
        for child, child_col, parent_col in _children(table):
            if child == table or child in path:
                return False  # circular / self-referencing — too risky to guess
            child_cond = f"{_q(child_col)} IN ({select_keys(table_sql, cond_sql, parent_col)})"
            if not visit(child, _q(child), child_cond, path | {table}):
                return False
            # appended AFTER its own dependents, so deepest rows are deleted first
            steps.append(
                CascadeStep(
                    table=child,
                    delete_sql=f"DELETE FROM {_q(child)} WHERE {child_cond}",
                    count_sql=f"SELECT COUNT(*) FROM {_q(child)} WHERE {child_cond}",
                )
            )
        return True

    if not visit(root_table, root_table_sql, root_cond_sql, frozenset()):
        return None
    return steps or None


def plan_for_delete(statement) -> Optional[list[CascadeStep]]:
    """Plan from a parsed sqlglot DELETE (see write_validator)."""
    from sqlglot import exp  # lazy: keeps plan_cascade importable/testable without sqlglot

    if not isinstance(statement, exp.Delete) or statement.args.get("using"):
        return None
    table = statement.this
    if not isinstance(table, exp.Table):
        return None
    where = statement.args.get("where")
    cond_sql = where.this.sql(dialect="postgres") if where is not None else None
    return plan_cascade(table.name, table.sql(dialect="postgres"), cond_sql)
