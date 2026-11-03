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


# Cache is separated by identity. A process-wide cache containing one user's CSV
# schema must never be reused for another user or workspace.
_schema_cache: dict[tuple[str | None, str | None], dict[str, TableInfo]] = {}


def _inspect_tables(engine, table_names: list[str] | None = None) -> dict[str, TableInfo]:
    inspector = inspect(engine)
    available = set(inspector.get_table_names())
    names = sorted(available if table_names is None else (set(table_names) & available))
    schema: dict[str, TableInfo] = {}
    for table_name in names:
        pk_columns = set(inspector.get_pk_constraint(table_name).get("constrained_columns", []) or [])
        fk_lookup: dict[str, str] = {}
        for fk in inspector.get_foreign_keys(table_name):
            for local_col, ref_col in zip(fk.get("constrained_columns") or [], fk.get("referred_columns") or []):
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
    return schema


def get_schema(
    force_refresh: bool = False,
    user_id: str | None = None,
    workspace_id: str | None = None,
) -> dict[str, TableInfo]:
    """Return schema visible in the requested scope.

    If workspace_id is supplied, only that workspace's CSV uploads are included.
    Otherwise, when user_id is supplied, only that user's personal CSV uploads
    (workspace_id IS NULL) are included. If the scope has no CSV uploads, fall
    back to the configured target database schema.
    """
    cache_key = (str(user_id) if user_id is not None else None,
                 str(workspace_id) if workspace_id is not None else None)
    if cache_key in _schema_cache and not force_refresh:
        return _schema_cache[cache_key]

    scoped = user_id is not None or workspace_id is not None
    if scoped:
        from app.db.session import AppSessionLocal
        from app.db.models import CsvUpload
        with AppSessionLocal() as session:
            query = session.query(CsvUpload)
            if workspace_id is not None:
                query = query.filter(CsvUpload.workspace_id == workspace_id)
            else:
                query = query.filter(
                    CsvUpload.user_id == user_id,
                    CsvUpload.workspace_id.is_(None),
                )
            uploads = query.all()
        table_names = [u.table_name for u in uploads if u.table_name]
        if table_names:
            schema = _inspect_tables(app_engine, table_names)
            _schema_cache[cache_key] = schema
            return schema

    schema = _inspect_tables(target_engine)
    _schema_cache[cache_key] = schema
    return schema


def refresh_schema_cache(
    user_id: str | None = None,
    workspace_id: str | None = None,
) -> dict[str, TableInfo]:
    """Invalidate and rebuild one scope, or every cached scope when omitted."""
    if user_id is None and workspace_id is None:
        _schema_cache.clear()
        return get_schema(force_refresh=True)
    key = (str(user_id) if user_id is not None else None,
           str(workspace_id) if workspace_id is not None else None)
    _schema_cache.pop(key, None)
    return get_schema(force_refresh=True, user_id=user_id, workspace_id=workspace_id)


def get_all_table_names(
    user_id: str | None = None, workspace_id: str | None = None
) -> list[str]:
    return list(get_schema(user_id=user_id, workspace_id=workspace_id).keys())


def get_all_column_names(
    table_name: str, user_id: str | None = None, workspace_id: str | None = None
) -> set[str]:
    schema = get_schema(user_id=user_id, workspace_id=workspace_id)
    if table_name not in schema:
        return set()
    return {column.name for column in schema[table_name].columns}
