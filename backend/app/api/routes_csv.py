"""
CSV Upload & Processing API

POST /api/csv/upload   — upload a CSV file; returns analysis + table_name
GET  /api/csv/uploads  — list user's CSV uploads
"""

import json
import re
import uuid
from io import StringIO
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.auth.deps import get_current_user
from app.db.models import CsvUpload, User
from app.db.session import get_app_db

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
    base = re.sub(r"_+", "_", base).strip("_").lower()[:40]
    short_id = str(uuid.uuid4()).replace("-", "")[:8]
    return f"csv_{base}_{short_id}"


@router.post("/upload")
async def upload_csv(
    file: UploadFile = File(...),
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    if not file.filename.endswith(".csv"):
        raise HTTPException(400, "Only CSV files are accepted.")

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
        non_empty = [v for v in vals if v is not None and v != ""]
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

    # Duplicate detection (across all columns)
    seen = set()
    duplicate_count = 0
    for row in rows:
        key = tuple(row.get(c, "") for c in columns)
        if key in seen:
            duplicate_count += 1
        seen.add(key)

    table_name = _sanitize_table_name(file.filename, current_user.id)

    upload = CsvUpload(
        user_id=current_user.id,
        workspace_id=workspace_id,
        filename=file.filename,
        table_name=table_name,
        row_count=len(rows),
        column_info=json.dumps(column_info),
        sensitive_columns=json.dumps(sensitive_cols),
    )
    db.add(upload)
    db.commit()
    db.refresh(upload)

    # Return preview (sensitive columns masked in sample data)
    sample_rows = []
    for row in rows[:5]:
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
        "row_count": len(rows),
        "duplicate_count": duplicate_count,
        "columns": column_info,
        "sensitive_columns": sensitive_cols,
        "sample_rows": sample_rows,
    }


@router.get("/uploads")
def list_uploads(
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    uploads = (
        db.query(CsvUpload)
        .filter(CsvUpload.user_id == current_user.id)
        .order_by(CsvUpload.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": u.id,
            "filename": u.filename,
            "table_name": u.table_name,
            "row_count": u.row_count,
            "created_at": u.created_at.isoformat(),
        }
        for u in uploads
    ]
