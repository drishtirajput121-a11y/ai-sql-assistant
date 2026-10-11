"""
Reads the ACTUAL structure of the target database (tables, columns,
primary/foreign keys) via SQLAlchemy's inspector — this is what powers
both the "Database Schema" panel in the frontend and the whitelist that
sql/validator.py checks generated SQL against.

Cached in memory after the first call since schema rarely changes
mid-session. Restart the server (or call refresh_schema_cache()) if you
alter the target database's structure.
"""

from dataclasses import dataclass, field
from sqlalchemy import inspect

from app.db.session import target_engine


@dataclass
class ColumnInfo:
    name: str
    type: str
    is_primary_key: bool = False
    is_foreign_key: bool = False
    foreign_key_ref: str | None = None  # "other_table.column"


@dataclass
class TableInfo:
    name: str
    columns: list[ColumnInfo] = field(default_factory=list)

    def as_text(self) -> str:
        """Flat text description used both for the LLM prompt and for
        generating this table's embedding in rag/embeddings.py."""
        col_descriptions = ", ".join(
            f"{c.name} ({c.type}{' PK' if c.is_primary_key else ''}"
            f"{' FK->' + c.foreign_key_ref if c.foreign_key_ref else ''})"
            for c in self.columns
        )
        return f"Table '{self.name}' with columns: {col_descriptions}"


_schema_cache: dict[str, TableInfo] | None = None


def get_schema(force_refresh: bool = False) -> dict[str, TableInfo]:
    """Returns {table_name: TableInfo}, from cache unless force_refresh."""
    global _schema_cache
    if _schema_cache is not None and not force_refresh:
        return _schema_cache

    inspector = inspect(target_engine)
    schema: dict[str, TableInfo] = {}

    for table_name in inspector.get_table_names():
        pk_columns = set(inspector.get_pk_constraint(table_name).get("constrained_columns", []))

        fk_lookup: dict[str, str] = {}
        for fk in inspector.get_foreign_keys(table_name):
            # fk["constrained_columns"] and fk["referred_table"]/["referred_columns"]
            # are parallel lists; zip them in case of composite FKs.
            for local_col, ref_col in zip(fk["constrained_columns"], fk["referred_columns"]):
                fk_lookup[local_col] = f"{fk['referred_table']}.{ref_col}"

        columns = [
            ColumnInfo(
                name=col["name"],
                type=str(col["type"]),
                is_primary_key=col["name"] in pk_columns,
                is_foreign_key=col["name"] in fk_lookup,
                foreign_key_ref=fk_lookup.get(col["name"]),
            )
            for col in inspector.get_columns(table_name)
        ]

        schema[table_name] = TableInfo(name=table_name, columns=columns)

    _schema_cache = schema
    return schema


def refresh_schema_cache() -> dict[str, TableInfo]:
    return get_schema(force_refresh=True)


def get_all_table_names() -> list[str]:
    return list(get_schema().keys())


def get_all_column_names(table_name: str) -> set[str]:
    """Used by the validator to check a query only touches real columns."""
    schema = get_schema()
    if table_name not in schema:
        return set()
    return {c.name for c in schema[table_name].columns}
