from fastapi import APIRouter

from app.sql.schema_introspector import get_schema, refresh_schema_cache
from app.rag.retriever import refresh_table_embeddings

router = APIRouter(prefix="/api/schema", tags=["schema"])


@router.get("")
def get_database_schema():
    """Shape matches what the frontend's Database Schema page expects:
    a list of tables, each with a list of columns and PK/FK tags."""
    schema = get_schema()
    return {
        "schema": "public",
        "tables": [
            {
                "name": table.name,
                "columns": [
                    {
                        "name": col.name,
                        "tag": "PK" if col.is_primary_key else ("FK" if col.is_foreign_key else None),
                    }
                    for col in table.columns
                ],
            }
            for table in schema.values()
        ],
    }


@router.post("/refresh")
def refresh_schema():
    """Call this after altering the target database's structure."""
    refresh_schema_cache()
    refresh_table_embeddings()
    return {"status": "refreshed"}
