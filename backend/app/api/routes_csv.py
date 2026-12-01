"""
CSV Upload & Processing API

POST /api/csv/upload   — upload 1 to 5 CSV files at once; returns analysis + table_names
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

from app.api.routes_workspace import _get_workspace_or_404, _require_member, _require_admin, workspace_admin_ids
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


def mask_sensitive_csv_rows(
    tables_used: list[str],
    columns: list[str],
    rows: list[dict],
    db: Session,
    workspace_id: Optional[str],
    user_id: str,
) -> None:
    """Mask columns marked sensitive on any referenced CSV uploads in-place."""
    if not rows or not columns:
        return
    sens_set: set[str] = set()
    for t in tables_used:
        if t.startswith("csv_"):
            q = db.query(CsvUpload).filter(CsvUpload.table_name == t)
            if workspace_id:
                q = q.filter(CsvUpload.workspace_id == workspace_id)
            else:
                q = q.filter(CsvUpload.user_id == user_id, CsvUpload.workspace_id.is_(None))
            upload = q.first()
            if upload and upload.sensitive_columns:
                try:
                    sens_set.update(s.lower().strip() for s in json.loads(upload.sensitive_columns))
                except Exception:
                    pass
    if not sens_set:
        return
    for r in rows:
        for col in columns:
            if col.split(".")[-1].lower().strip() in sens_set:
                r[col] = "*** hidden ***"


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
    files: Optional[list[UploadFile]] = File(None),
    file: Optional[UploadFile] = File(None),
    workspace_id: Optional[str] = None,
    remove_nulls: bool = True,
    remove_duplicates: bool = True,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    upload_list: list[UploadFile] = []
    seen_names = set()
    if files:
        for f in files:
            if f and f.filename:
                fn = f.filename.lower()
                if fn not in seen_names:
                    seen_names.add(fn)
                    upload_list.append(f)
    if file and file.filename:
        fn = file.filename.lower()
        if fn not in seen_names:
            seen_names.add(fn)
            upload_list.append(file)

    if not upload_list:
        raise HTTPException(400, "No CSV files provided.")

    if workspace_id:
        _require_member(workspace_id, current_user, db)
        ws = _get_workspace_or_404(workspace_id, db)
        if current_user.id not in workspace_admin_ids(ws, db):
            raise HTTPException(403, "Only workspace admins can upload CSV files to a workspace.")

    ensure_app_schema_is_current()

    # --- Check 5-file limit ---
    existing_query = db.query(CsvUpload).filter(CsvUpload.user_id == current_user.id)
    if workspace_id:
        existing_query = existing_query.filter(CsvUpload.workspace_id == workspace_id)
    else:
        existing_query = existing_query.filter(CsvUpload.workspace_id.is_(None))

    existing_files = existing_query.all()
    existing_by_name = {f.filename.lower(): f for f in existing_files}

    new_count = sum(1 for f in upload_list if f.filename.lower() not in existing_by_name)
    if len(existing_files) + new_count > MAX_CSV_FILES:
        raise HTTPException(
            400,
            f"Upload limit reached: You can store at most {MAX_CSV_FILES} files. "
            f"You currently have {len(existing_files)} files stored and tried to add {new_count} new file(s)."
        )

    processed_items = []

    for f in upload_list:
        if not f.filename.endswith(".csv"):
            raise HTTPException(400, f"'{f.filename}' is not a CSV file. Only CSV files are accepted.")

        content_bytes = await f.read()
        if len(content_bytes) > 10 * 1024 * 1024:
            raise HTTPException(413, f"File '{f.filename}' is too large. Maximum size is 10 MB per file.")

        try:
            content = content_bytes.decode("utf-8-sig")
        except UnicodeDecodeError:
            content = content_bytes.decode("latin-1")

        import csv as csv_mod
        reader = csv_mod.DictReader(StringIO(content))
        try:
            rows = list(reader)
        except Exception as e:
            raise HTTPException(400, f"Could not parse '{f.filename}': {e}")

        if not rows:
            raise HTTPException(400, f"'{f.filename}' is empty or has no data rows.")

        columns = list(rows[0].keys()) if rows else []
        if not columns:
            raise HTTPException(400, f"'{f.filename}' has no columns.")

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

            column_info.append({
                "name": col,
                "detected_type": _detect_type(vals),
                "null_count": null_count,
                "null_pct": null_pct,
                "total": len(vals),
                "is_sensitive": is_sensitive,
            })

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

        # Replace previous file with same filename if any
        same_past = existing_by_name.get(f.filename.lower())
        if same_past:
            if same_past.table_name and same_past.table_name != "csv_uploads":
                try:
                    with app_engine.begin() as conn:
                        conn.execute(text(f'DROP TABLE IF EXISTS "{same_past.table_name}"'))
                except Exception:
                    pass
            db.delete(same_past)
            db.commit()

        table_name = _sanitize_table_name(f.filename, current_user.id)
        _create_and_populate_table(table_name, column_info, rows_to_store)

        processed_items.append({
            "filename": f.filename,
            "table_name": table_name,
            "column_info": column_info,
            "columns": columns,
            "sensitive_cols": sensitive_cols,
            "original_rows": len(rows),
            "rows_to_store": rows_to_store,
            "null_rows_removed": null_rows_removed if remove_nulls else 0,
            "duplicate_count": duplicate_count,
            "duplicates_removed": duplicate_count if remove_duplicates else 0,
        })

    # Prepare metadata of other existing tables
    all_other_meta = []
    remaining_existing = db.query(CsvUpload).filter(
        CsvUpload.user_id == current_user.id,
        CsvUpload.workspace_id == workspace_id if workspace_id else CsvUpload.workspace_id.is_(None)
    ).all()
    for ex in remaining_existing:
        if ex.column_info:
            try:
                cols = json.loads(ex.column_info)
                all_other_meta.append({
                    "table_name": ex.table_name,
                    "filename": ex.filename,
                    "columns": cols,
                    "primary_key": next((c["name"] for c in cols if c.get("is_primary_key") or c.get("tag") == "PK"), None),
                })
            except Exception:
                pass

    final_results = []
    for item in processed_items:
        t_name = item["table_name"]
        col_info = item["column_info"]

        # Other tables context includes other files in this batch + existing files
        others = [m for m in all_other_meta if m["table_name"] != t_name]
        for other_item in processed_items:
            if other_item["table_name"] != t_name:
                others.append({
                    "table_name": other_item["table_name"],
                    "filename": other_item["filename"],
                    "columns": other_item["column_info"],
                    "primary_key": next((c["name"] for c in other_item["column_info"] if c.get("is_primary_key") or c.get("tag") == "PK"), None),
                })

        pk_name = None
        reasoning = ""
        try:
            from app.sql.constraint_judge import judge_table_constraints
            constraint_res = judge_table_constraints(t_name, col_info, other_tables=others)
            col_info = constraint_res.get("columns", col_info)
            pk_name = constraint_res.get("primary_key")
            reasoning = constraint_res.get("reasoning", "")
        except Exception:
            pass

        upload = CsvUpload(
            user_id=current_user.id,
            workspace_id=workspace_id,
            filename=item["filename"],
            table_name=t_name,
            row_count=len(item["rows_to_store"]),
            column_info=json.dumps(col_info),
            sensitive_columns=json.dumps(item["sensitive_cols"]),
        )
        db.add(upload)
        db.commit()
        db.refresh(upload)

        sample_rows = []
        for r in item["rows_to_store"][:5]:
            safe_row = {}
            for col in item["columns"]:
                if col in item["sensitive_cols"]:
                    safe_row[col] = "*** hidden ***"
                else:
                    safe_row[col] = r.get(col)
            sample_rows.append(safe_row)

        res_dict = {
            "id": upload.id,
            "filename": item["filename"],
            "table_name": t_name,
            "primary_key": pk_name,
            "ai_constraint_reasoning": reasoning,
            "original_rows": item["original_rows"],
            "row_count": len(item["rows_to_store"]),
            "null_rows_removed": item["null_rows_removed"],
            "duplicate_count": item["duplicate_count"],
            "duplicates_removed": item["duplicates_removed"],
            "columns": col_info,
            "sensitive_columns": item["sensitive_cols"],
            "sample_rows": sample_rows,
            "raw_sample_rows": item["rows_to_store"][:5],
        }
        final_results.append(res_dict)

    try:
        refresh_schema_cache()
    except Exception:
        pass

    if len(final_results) == 1:
        single = dict(final_results[0])
        single["batch"] = False
        single["results"] = [final_results[0]]
        return single

    first = final_results[0]
    return {
        "batch": True,
        "id": first["id"],
        "filename": ", ".join(r["filename"] for r in final_results),
        "table_name": first["table_name"],
        "primary_key": first["primary_key"],
        "ai_constraint_reasoning": first["ai_constraint_reasoning"],
        "original_rows": sum(r["original_rows"] for r in final_results),
        "row_count": sum(r["row_count"] for r in final_results),
        "null_rows_removed": sum(r["null_rows_removed"] for r in final_results),
        "duplicate_count": sum(r["duplicate_count"] for r in final_results),
        "duplicates_removed": sum(r["duplicates_removed"] for r in final_results),
        "columns": first["columns"],
        "sensitive_columns": first["sensitive_columns"],
        "sample_rows": first["sample_rows"],
        "raw_sample_rows": first["raw_sample_rows"],
        "results": final_results,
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
    if upload.workspace_id:
        # Shared workspace uploads can only be managed by current workspace admins.
        _require_admin(upload.workspace_id, current_user, db)
    elif upload.user_id != current_user.id:
        # Personal uploads remain private to their uploader.
        raise HTTPException(403, "Only the owner can modify column visibility.")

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
    if upload.workspace_id:
        # A workspace admin may manage shared uploads; analysts/viewers may not.
        _require_admin(upload.workspace_id, current_user, db)
    elif upload.user_id != current_user.id:
        # Personal uploads can only be deleted by their uploader.
        raise HTTPException(403, "Only the owner can delete this personal file.")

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
