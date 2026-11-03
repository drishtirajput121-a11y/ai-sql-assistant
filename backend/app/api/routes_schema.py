import json
from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import Session

from app.auth.deps import get_current_user
from app.db.models import CsvUpload, User
from app.db.session import app_engine, get_app_db
from app.sql.schema_introspector import refresh_schema_cache
from app.sql.constraint_judge import judge_table_constraints

router = APIRouter(prefix="/api/schema", tags=["schema"])


@router.get("")
def get_database_schema(
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    """Returns schema ONLY for the currently uploaded CSV file belonging to
    the current user (and workspace).
    Judges Primary Key, Unique, Not Null, and Foreign Key constraints based on
    actual records and AI inference.
    When no file has been uploaded, returns an empty table list.
    """
    query = db.query(CsvUpload).filter(CsvUpload.user_id == current_user.id)
    if workspace_id:
        query = query.filter(CsvUpload.workspace_id == workspace_id)
    active_upload = query.order_by(CsvUpload.created_at.desc()).first()

    # No file uploaded — return empty state, nothing by default
    if not active_upload:
        return {
            "schema": None,
            "is_uploaded_file": False,
            "filename": None,
            "table_name": None,
            "row_count": None,
            "uploaded_at": None,
            "tables": [],
        }

    # Inspect the actual table from app_engine (SQLite) directly
    columns = []
    try:
        app_insp = sa_inspect(app_engine)
        if active_upload.table_name in app_insp.get_table_names():
            raw_cols = app_insp.get_columns(active_upload.table_name)
            columns = [
                {
                    "name": col["name"],
                    "type": str(col["type"]),
                    "tag": None,
                }
                for col in raw_cols
            ]
    except Exception:
        pass

    # Fallback to column_info stored on CsvUpload record
    if not columns and active_upload.column_info:
        try:
            col_list = json.loads(active_upload.column_info)
            columns = [
                {
                    "name": col["name"],
                    "type": col.get("detected_type", "TEXT").upper(),
                    "tag": None,
                }
                for col in col_list
            ]
        except Exception:
            pass

    if not columns:
        # Physical table doesn't exist and no column info — treat as no file
        return {
            "schema": None,
            "is_uploaded_file": False,
            "filename": None,
            "table_name": None,
            "row_count": None,
            "uploaded_at": None,
            "tables": [],
        }

    # Judge Primary Key and constraints by records + AI
    judged_columns = columns
    pk_name = None
    reasoning = ""
    try:
        constraint_res = judge_table_constraints(active_upload.table_name, columns)
        judged_columns = constraint_res.get("columns", columns)
        pk_name = constraint_res.get("primary_key")
        reasoning = constraint_res.get("reasoning", "")
    except Exception:
        pass

    return {
        "id": active_upload.id,
        "schema": "uploaded_file",
        "is_uploaded_file": True,
        "filename": active_upload.filename,
        "table_name": active_upload.table_name,
        "row_count": active_upload.row_count,
        "uploaded_at": active_upload.created_at.isoformat() if active_upload.created_at else None,
        "tables": [
            {
                "name": active_upload.table_name,
                "display_name": active_upload.filename,
                "row_count": active_upload.row_count,
                "primary_key": pk_name,
                "ai_constraint_reasoning": reasoning,
                "columns": judged_columns,
            }
        ],
    }


@router.post("/refresh")
def refresh_schema():
    """Call this after uploading or deleting a CSV file."""
    refresh_schema_cache()
    return {"status": "refreshed"}
