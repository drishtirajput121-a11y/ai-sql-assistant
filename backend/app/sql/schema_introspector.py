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

from app.db.session import target_engine, app_engine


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
        """Flat text description of this table, used in the LLM prompt."""
        col_descriptions = ", ".join(
            f"{c.name} ({c.type}{' PK' if c.is_primary_key else ''}"
            f"{' FK->' + c.foreign_key_ref if c.foreign_key_ref else ''})"
            for c in self.columns
        )
        return f"Table '{self.name}' with columns: {col_descriptions}"


_schema_cache: dict[str, TableInfo] | None = None


def get_schema(force_refresh: bool = False) -> dict[str, TableInfo]:
    """Returns {table_name: TableInfo}, from cache unless force_refresh.
    When a CSV file is uploaded, returns schema ONLY for that uploaded file,
    excluding past files and target database tables.
    """
    global _schema_cache
    if _schema_cache is not None and not force_refresh:
        return _schema_cache

    # 1. Check if there is an active uploaded CSV file in the system
    try:
        from app.db.session import AppSessionLocal
        from app.db.models import CsvUpload
        with AppSessionLocal() as s:
            active_upload = s.query(CsvUpload).order_by(CsvUpload.created_at.desc()).first()
            if active_upload:
                app_inspector = inspect(app_engine)
                if active_upload.table_name in app_inspector.get_table_names():
                    csv_columns = [
                        ColumnInfo(
                            name=col["name"],
                            type=str(col["type"]),
                            is_primary_key=False,
                            is_foreign_key=False,
                        )
                        for col in app_inspector.get_columns(active_upload.table_name)
                    ]
                    schema = {
                        active_upload.table_name: TableInfo(
                            name=active_upload.table_name,
                            columns=csv_columns,
                        )
                    }
                    _schema_cache = schema
                    return schema
    except Exception:
        pass

    # 2. Otherwise fall back to target_engine tables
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
    global _schema_cache
    _schema_cache = None
    return get_schema(force_refresh=True)


def get_all_table_names() -> list[str]:
    return list(get_schema().keys())


def get_all_column_names(table_name: str) -> set[str]:
    """Used by the validator to check a query only touches real columns."""
    schema = get_schema()
    if table_name not in schema:
        return set()
    return {c.name for c in schema[table_name].columns}
