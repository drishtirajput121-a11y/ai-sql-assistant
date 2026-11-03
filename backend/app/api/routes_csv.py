"""
CSV Upload & Processing API

POST /api/csv/upload   — upload a CSV file; returns analysis + table_name (up to 5 files per user/workspace)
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

MAX_CSV_FILES = 5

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
        _require_member(workspace_id, current_user, db)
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

    # Parse CSV manually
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

    # 2. NULL rows removal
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

    rows_to_store = cleaned_rows if (cleaned_rows or not remove_nulls) else unique_rows
    if not cleaned_rows and remove_nulls:
        null_rows_removed = 0

    table_name = _sanitize_table_name(file.filename, current_user.id)

    ensure_app_schema_is_current()

    # --- Multi-file support: at most 5 files limit ---
    existing_query = db.query(CsvUpload).filter(CsvUpload.user_id == current_user.id)
    if workspace_id:
        existing_query = existing_query.filter(CsvUpload.workspace_id == workspace_id)
    else:
        existing_query = existing_query.filter(CsvUpload.workspace_id.is_(None))

    existing_files = existing_query.all()

    # If file with same filename already exists, replace that specific one:
    same_file = next((f for f in existing_files if f.filename.lower() == file.filename.lower()), None)
    if same_file:
        if same_file.table_name and same_file.table_name != "csv_uploads":
            try:
                with app_engine.begin() as conn:
                    conn.execute(text(f'DROP TABLE IF EXISTS "{same_file.table_name}"'))
            except Exception:
                pass
        db.delete(same_file)
        db.commit()
    elif len(existing_files) >= MAX_CSV_FILES:
        raise HTTPException(
            400,
            f"Upload limit reached: You can upload at most {MAX_CSV_FILES} files. "
            "Please delete an existing file from Stored Files or View Schema to upload a new one."
        )

    # Collect other existing tables for cross-table Foreign Key detection
    other_tables_meta = []
    for other in existing_files:
        if other != same_file and other.column_info:
            try:
                cols = json.loads(other.column_info)
                other_tables_meta.append({
                    "table_name": other.table_name,
                    "filename": other.filename,
                    "columns": cols,
                    "primary_key": next((c["name"] for c in cols if c.get("is_primary_key") or c.get("tag") == "PK"), None),
                })
            except Exception:
                pass

    # Store the cleaned data into the database
    _create_and_populate_table(table_name, column_info, rows_to_store)

    # Judge Primary Key, Unique, and Foreign Key constraints by actual records, other tables, and AI
    pk_name = None
    reasoning = ""
    try:
        from app.sql.constraint_judge import judge_table_constraints
        constraint_res = judge_table_constraints(table_name, column_info, other_tables=other_tables_meta)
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
        _require_member(workspace_id, current_user, db)
        admins = workspace_admin_ids(_get_workspace_or_404(workspace_id, db), db)
        query = db.query(CsvUpload).filter(
            CsvUpload.workspace_id == workspace_id, CsvUpload.user_id.in_(admins)
        )
    else:
        query = db.query(CsvUpload).filter(CsvUpload.user_id == current_user.id, CsvUpload.workspace_id.is_(None))
    uploads = query.order_by(CsvUpload.created_at.desc()).limit(MAX_CSV_FILES).all()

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

    # Drop physical table from database (never drop csv_uploads!)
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
