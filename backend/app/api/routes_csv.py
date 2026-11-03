"""
CSV Upload & Processing API

POST /api/csv/upload   — upload a CSV file; returns analysis + table_name
GET  /api/csv/uploads  — list my CSV uploads (or every file in a workspace I belong to: ?workspace_id=)
"""

import json
import re
import uuid
from io import StringIO
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.routes_workspace import _get_workspace_or_404, _require_member, workspace_admin_ids
from app.auth.deps import get_current_user
from app.db.models import CsvUpload, User
from app.db.session import app_engine, get_app_db, ensure_app_schema_is_current
from app.sql.schema_introspector import refresh_schema_cache

router = APIRouter(prefix="/api/csv", tags=["csv"])

# Column names that are considered sensitive — hidden from result previews
SENSITIVE_PATTERNS = [
    "email", "password", "passwd", "pwd", "ssn", "social_security",
    "credit_card", "card_number", "cvv", "phone", "mobile", "dob",
    "date_of_birth", "salary", "wage", "income", "token", "secret",
    "api_key", "private_key", "auth", "account_number", "routing",
]


def _is_sensitive(col_name: str) -> bool:
    col_lower = col_name.lower().replace(" ", "_").replace("-", "_")
    return any(pattern in col_lower for pattern in SENSITIVE_PATTERNS)


def _detect_type(values: list) -> str:
    non_null = [v for v in values if v is not None and v != ""]
    if not non_null:
        return "text"
    # Try integer
    try:
        [int(v) for v in non_null[:50]]
        return "integer"
    except (ValueError, TypeError):
        pass
    # Try float
    try:
        [float(v) for v in non_null[:50]]
        return "real"
    except (ValueError, TypeError):
        pass
    # Try boolean
    bool_vals = {"true", "false", "yes", "no", "1", "0"}
    if all(str(v).lower() in bool_vals for v in non_null[:50]):
        return "boolean"
    return "text"


def _sanitize_table_name(filename: str, user_id: str) -> str:
    base = re.sub(r"[^a-zA-Z0-9]", "_", filename.rsplit(".", 1)[0])
    base = re.sub(r"_+", "_", base).strip("_").lower()[:32]
    short_id = str(uuid.uuid4()).replace("-", "")[:8]
    return f"csv_{base}_{short_id}"


def _create_and_populate_table(table_name: str, column_info: list[dict], rows: list[dict]) -> None:
    col_defs = []
    col_names = [col["name"] for col in column_info]
    safe_col_names = [re.sub(r"[^a-zA-Z0-9_]", "_", c).strip("_") or f"col_{i}" for i, c in enumerate(col_names)]

    for safe_c, col in zip(safe_col_names, column_info):
        dtype = col["detected_type"]
        sql_type = "TEXT"
        if dtype == "integer":
            sql_type = "INTEGER"
        elif dtype == "real":
            sql_type = "REAL"
        elif dtype == "boolean":
            sql_type = "INTEGER"
        col_defs.append(f'"{safe_c}" {sql_type}')

    create_sql = f'CREATE TABLE IF NOT EXISTS "{table_name}" ({", ".join(col_defs)})'

    with app_engine.begin() as conn:
        conn.execute(text(f'DROP TABLE IF EXISTS "{table_name}"'))
        conn.execute(text(create_sql))

        if rows:
            cols_clause = ", ".join(f'"{c}"' for c in safe_col_names)
            placeholders = ", ".join(f":{c}" for c in safe_col_names)
            insert_sql = f'INSERT INTO "{table_name}" ({cols_clause}) VALUES ({placeholders})'

            insert_data = []
            for r in rows:
                row_dict = {}
                for orig_col, safe_c, c_info in zip(col_names, safe_col_names, column_info):
                    val = r.get(orig_col)
                    dtype = c_info["detected_type"]
                    if val is None or str(val).strip() == "":
                        row_dict[safe_c] = None
                    elif dtype == "integer":
                        try:
                            row_dict[safe_c] = int(val)
                        except (ValueError, TypeError):
                            row_dict[safe_c] = None
                    elif dtype == "real":
                        try:
                            row_dict[safe_c] = float(val)
                        except (ValueError, TypeError):
                            row_dict[safe_c] = None
                    elif dtype == "boolean":
                        row_dict[safe_c] = 1 if str(val).lower() in ("true", "1", "yes") else 0
                    else:
                        row_dict[safe_c] = str(val)
                insert_data.append(row_dict)

            conn.execute(text(insert_sql), insert_data)

    try:
        refresh_schema_cache()
    except Exception:
        pass


@router.post("/upload")
async def upload_csv(
    file: UploadFile = File(...),
    workspace_id: Optional[str] = None,
    remove_nulls: bool = True,
    remove_duplicates: bool = True,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    if not file.filename.endswith(".csv"):
        raise HTTPException(400, "Only CSV files are accepted.")

    if workspace_id:
        # Only workspace admins may put a file in a workspace; everyone else just sees its schema.
        _require_member(workspace_id, current_user, db)  # 404 / 403 for non-members
        ws = _get_workspace_or_404(workspace_id, db)
        if current_user.id not in workspace_admin_ids(ws, db):
            raise HTTPException(403, "Only workspace admins can upload CSV files to a workspace.")

    content_bytes = await file.read()
    if len(content_bytes) > 10 * 1024 * 1024:  # 10 MB limit
        raise HTTPException(413, "File too large. Maximum size is 10 MB.")

    try:
        content = content_bytes.decode("utf-8-sig")  # handle BOM
    except UnicodeDecodeError:
        content = content_bytes.decode("latin-1")

    # Parse CSV manually (no pandas dependency)
    import csv as csv_mod
    reader = csv_mod.DictReader(StringIO(content))
    try:
        rows = list(reader)
    except Exception as e:
        raise HTTPException(400, f"Could not parse CSV: {e}")

    if not rows:
        raise HTTPException(400, "CSV file is empty or has no data rows.")

    columns = list(rows[0].keys()) if rows else []
    if not columns:
        raise HTTPException(400, "CSV has no columns.")

    # --- Data processing ---
    col_data = {col: [row.get(col) for row in rows] for col in columns}

    column_info = []
    sensitive_cols = []

    for col in columns:
        vals = col_data[col]
        non_empty = [v for v in vals if v is not None and str(v).strip() != ""]
        null_count = len(vals) - len(non_empty)
        null_pct = round(null_count / len(vals) * 100, 1) if vals else 0

        is_sensitive = _is_sensitive(col)
        if is_sensitive:
            sensitive_cols.append(col)

        col_info = {
            "name": col,
            "detected_type": _detect_type(vals),
            "null_count": null_count,
            "null_pct": null_pct,
            "total": len(vals),
            "is_sensitive": is_sensitive,
        }
        column_info.append(col_info)

    # 1. Duplicate detection & removal
    seen = set()
    unique_rows = []
    duplicate_count = 0
    for row in rows:
        key = tuple(row.get(c, "") for c in columns)
        if key in seen:
            duplicate_count += 1
            if not remove_duplicates:
                unique_rows.append(row)
        else:
            seen.add(key)
            unique_rows.append(row)

    # 2. NULL rows removal: drop any row where any column value is missing/empty
    cleaned_rows = []
    null_rows_removed = 0
    for row in unique_rows:
        has_null = any(row.get(c) is None or str(row.get(c)).strip() == "" for c in columns)
        if has_null:
            null_rows_removed += 1
            if not remove_nulls:
                cleaned_rows.append(row)
        else:
            cleaned_rows.append(row)

    # Fallback: if remove_nulls drops all rows, keep unique rows so the table is not empty
    rows_to_store = cleaned_rows if (cleaned_rows or not remove_nulls) else unique_rows
    if not cleaned_rows and remove_nulls:
        null_rows_removed = 0

    table_name = _sanitize_table_name(file.filename, current_user.id)

    # Ensure app schema tables exist (like csv_uploads) before querying/inserting
    ensure_app_schema_is_current()

    # Replace this user's previous file IN THE SAME PLACE (their personal file, or their file in
    # this workspace). Other people's files — including ones shared in a workspace — are never
    # touched, and neither is any table that doesn't belong to one of those uploads.
    try:
        previous = db.query(CsvUpload).filter(CsvUpload.user_id == current_user.id)
        if workspace_id:
            previous = previous.filter(CsvUpload.workspace_id == workspace_id)
        else:
            previous = previous.filter(CsvUpload.workspace_id.is_(None))
        for past in previous.all():
            if past.table_name and past.table_name != "csv_uploads":
                try:
                    with app_engine.begin() as conn:
                        conn.execute(text(f'DROP TABLE IF EXISTS "{past.table_name}"'))
                except Exception:
                    pass
            db.delete(past)
        db.commit()
    except Exception:
        db.rollback()

    # Actually store the cleaned data into the system database
    _create_and_populate_table(table_name, column_info, rows_to_store)

    # Judge Primary Key, Unique, and other constraints by actual records and AI
    pk_name = None
    reasoning = ""
    try:
        from app.sql.constraint_judge import judge_table_constraints
        constraint_res = judge_table_constraints(table_name, column_info)
        column_info = constraint_res.get("columns", column_info)
        pk_name = constraint_res.get("primary_key")
        reasoning = constraint_res.get("reasoning", "")
    except Exception:
        pass

    upload = CsvUpload(
        user_id=current_user.id,
        workspace_id=workspace_id,
        filename=file.filename,
        table_name=table_name,
        row_count=len(rows_to_store),
        column_info=json.dumps(column_info),
        sensitive_columns=json.dumps(sensitive_cols),
    )
    db.add(upload)
    db.commit()
    db.refresh(upload)

    try:
        refresh_schema_cache()
    except Exception:
        pass

    # Return preview (sensitive columns masked in sample data)
    sample_rows = []
    for row in rows_to_store[:5]:
        safe_row = {}
        for col in columns:
            if col in sensitive_cols:
                safe_row[col] = "*** hidden ***"
            else:
                safe_row[col] = row.get(col)
        sample_rows.append(safe_row)

    return {
        "id": upload.id,
        "filename": file.filename,
        "table_name": table_name,
        "primary_key": pk_name,
        "ai_constraint_reasoning": reasoning,
        "original_rows": len(rows),
        "row_count": len(rows_to_store),
        "null_rows_removed": null_rows_removed if remove_nulls else 0,
        "duplicate_count": duplicate_count,
        "duplicates_removed": duplicate_count if remove_duplicates else 0,
        "columns": column_info,
        "sensitive_columns": sensitive_cols,
        "sample_rows": sample_rows,
        "raw_sample_rows": rows_to_store[:5],
    }


class UpdateSensitiveColumnsRequest(BaseModel):
    sensitive_columns: list[str]


@router.put("/uploads/{upload_id}/sensitive")
def update_sensitive_columns(
    upload_id: str,
    payload: UpdateSensitiveColumnsRequest,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    upload = db.get(CsvUpload, upload_id)
    if not upload:
        raise HTTPException(404, "Upload not found.")
    if upload.user_id != current_user.id:
        raise HTTPException(403, "Only the owner/admin can modify column visibility.")

    upload.sensitive_columns = json.dumps(payload.sensitive_columns)
    db.commit()
    return {"status": "updated", "sensitive_columns": payload.sensitive_columns}


@router.get("/uploads")
def list_uploads(
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    if workspace_id:
        _require_member(workspace_id, current_user, db)  # any member may see the shared files
        admins = workspace_admin_ids(_get_workspace_or_404(workspace_id, db), db)
        query = db.query(CsvUpload).filter(
            CsvUpload.workspace_id == workspace_id, CsvUpload.user_id.in_(admins)
        )
    else:
        query = db.query(CsvUpload).filter(CsvUpload.user_id == current_user.id)
    uploads = query.order_by(CsvUpload.created_at.desc()).limit(50).all()

    uploader_ids = {u.user_id for u in uploads}
    names = {u.id: u.name for u in db.query(User).filter(User.id.in_(uploader_ids)).all()} if uploader_ids else {}
    return [
        {
            "id": u.id,
            "filename": u.filename,
            "table_name": u.table_name,
            "row_count": u.row_count,
            "workspace_id": u.workspace_id,
            "uploaded_by": names.get(u.user_id, "Unknown"),
            "is_mine": u.user_id == current_user.id,
            "created_at": u.created_at.isoformat(),
        }
        for u in uploads
    ]


@router.delete("/uploads/{upload_id}")
def delete_upload(
    upload_id: str,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    upload = db.get(CsvUpload, upload_id)
    if not upload:
        raise HTTPException(404, "Upload not found.")
    if upload.user_id != current_user.id:
        raise HTTPException(403, "Only the owner can delete this file.")

    # Drop physical table from SQLite / app_engine (never drop csv_uploads!)
    if upload.table_name and upload.table_name != "csv_uploads":
        try:
            with app_engine.begin() as conn:
                conn.execute(text(f'DROP TABLE IF EXISTS "{upload.table_name}"'))
        except Exception:
            pass

    db.delete(upload)
    db.commit()

    try:
        refresh_schema_cache()
    except Exception:
        pass

    return {"status": "deleted", "id": upload_id}

