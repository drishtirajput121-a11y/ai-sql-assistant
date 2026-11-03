"""
Schema endpoint: which uploaded file(s) can the caller see, and what do they look like?

* No `workspace_id`  -> the caller's uploaded files (up to 5), with cross-table Foreign Keys resolved.
* `workspace_id`     -> the files the workspace ADMIN(S) uploaded (up to 5), visible to every member.
"""

import json
import re
from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import Session

from app.api.routes_workspace import _require_member, workspace_admin_ids
from app.auth.deps import get_current_user
from app.db.models import CsvUpload, User, Workspace
from app.db.session import app_engine, get_app_db
from app.sql.constraint_judge import judge_table_constraints, resolve_cross_table_foreign_keys
from app.sql.schema_introspector import refresh_schema_cache

router = APIRouter(prefix="/api/schema", tags=["schema"])


def _empty() -> dict:
    return {
        "schema": None,
        "is_uploaded_file": False,
        "filename": None,
        "table_name": None,
        "row_count": None,
        "uploaded_at": None,
        "tables": [],
    }


# ─────────────────────── small helpers ───────────────────────

def _csv_set(raw: Optional[str]) -> set[str]:
    """'Orders, Salary ' -> {'orders', 'salary'}"""
    return {part.strip().lower() for part in (raw or "").split(",") if part.strip()}


def _json_list(raw: Optional[str]) -> list:
    try:
        data = json.loads(raw or "[]")
        return data if isinstance(data, list) else []
    except (TypeError, ValueError):
        return []


def _safe_name(name: str) -> str:
    """Same renaming the CSV upload applies to column names when it creates the table."""
    return re.sub(r"[^a-zA-Z0-9_]", "_", name).strip("_")


def _physical_columns(table_name: str) -> list[dict]:
    """Columns of the real table, or [] if it no longer exists."""
    try:
        insp = sa_inspect(app_engine)
        if insp.has_table(table_name):
            return [{"name": c["name"], "type": str(c["type"])} for c in insp.get_columns(table_name)]
    except Exception:
        pass
    return []


def _stored_columns(upload: CsvUpload) -> list[dict]:
    return [c for c in _json_list(upload.column_info) if isinstance(c, dict) and c.get("name")]


def _describe_upload(upload: CsvUpload, rejudge: bool) -> tuple[list[dict], Optional[str], str]:
    """(columns with constraint tags, primary key name, reasoning) for one uploaded file.

    rejudge=True re-runs the record/AI constraint judge on the current rows.
    rejudge=False reuses what was judged at upload time.
    """
    physical = _physical_columns(upload.table_name)
    stored = _stored_columns(upload)
    if not physical and stored:  # table is gone but we still remember its columns
        physical = [
            {"name": c["name"], "type": str(c.get("type") or c.get("detected_type") or "text").upper()}
            for c in stored
        ]
    if not physical:
        return [], None, ""

    columns = [{"name": c["name"], "type": c["type"], "tag": None} for c in physical]

    if rejudge:
        try:
            res = judge_table_constraints(upload.table_name, columns)
            return res.get("columns", columns), res.get("primary_key"), res.get("reasoning", "")
        except Exception:
            return columns, None, ""

    by_name = {c["name"]: c for c in stored}
    by_safe = {_safe_name(c["name"]): c for c in stored}
    enriched, pk = [], None
    for col in columns:
        meta = by_name.get(col["name"]) or by_safe.get(col["name"]) or {}
        col = {
            **col,
            "tag": meta.get("tag"),
            "is_primary_key": bool(meta.get("is_primary_key")),
            "is_unique": bool(meta.get("is_unique")),
            "is_not_null": bool(meta.get("is_not_null")),
            "is_foreign_key": bool(meta.get("is_foreign_key")),
            "references_table": meta.get("references_table"),
            "references_column": meta.get("references_column"),
        }
        if col["is_primary_key"] and pk is None:
            pk = col["name"]
        enriched.append(col)

    if not any(c["tag"] or c["is_primary_key"] for c in enriched):
        # Older upload with no stored judgement — judge once now.
        return _describe_upload(upload, rejudge=True)

    reasoning = f"`{pk}` was judged the primary key when this file was uploaded." if pk else ""
    return enriched, pk, reasoning


def _table_payload(upload: CsvUpload, columns: list[dict], pk: Optional[str], reasoning: str,
                   uploader_name: str, viewer_id: str) -> dict:
    sensitive = {s.lower() for s in _json_list(upload.sensitive_columns) if isinstance(s, str)}
    sensitive |= {_safe_name(s).lower() for s in sensitive}
    for col in columns:
        col["is_sensitive"] = col["name"].lower() in sensitive
    return {
        "name": upload.table_name,
        "display_name": upload.filename,
        "filename": upload.filename,
        "row_count": upload.row_count,
        "primary_key": pk,
        "ai_constraint_reasoning": reasoning,
        "columns": columns,
        "upload_id": upload.id,
        "uploaded_by": uploader_name,
        "uploaded_by_id": upload.user_id,
        "uploaded_at": upload.created_at.isoformat() if upload.created_at else None,
        "is_mine": upload.user_id == viewer_id,
    }


# ─────────────────────── routes ───────────────────────

@router.get("")
def get_database_schema(
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    if workspace_id:
        return _workspace_schema(workspace_id, db, current_user)
    return _personal_schema(db, current_user)


def _personal_schema(db: Session, current_user: User) -> dict:
    """The caller's own uploaded files (up to 5). Cross-table Foreign Keys are automatically resolved."""
    uploads = (
        db.query(CsvUpload)
        .filter(CsvUpload.user_id == current_user.id, CsvUpload.workspace_id.is_(None))
        .order_by(CsvUpload.created_at.desc())
        .limit(5)
        .all()
    )
    if not uploads:
        return _empty()

    tables = []
    for upload in uploads:
        columns, pk, reasoning = _describe_upload(upload, rejudge=False)
        if not columns:
            continue
        tables.append(_table_payload(upload, columns, pk, reasoning, current_user.name, current_user.id))

    if not tables:
        return _empty()

    # Automatically resolve cross-table Foreign Key relationships between the user's files
    tables = resolve_cross_table_foreign_keys(tables, app_engine)

    first = tables[0]
    total_rows = sum(t["row_count"] or 0 for t in tables)

    return {
        "id": first["upload_id"],
        "schema": "uploaded_files",
        "is_uploaded_file": True,
        "filename": ", ".join(t["filename"] for t in tables),
        "table_name": first["name"],
        "row_count": total_rows,
        "uploaded_at": first["uploaded_at"],
        "tables": tables,
    }


def _workspace_schema(workspace_id: str, db: Session, current_user: User) -> dict:
    """The admin-uploaded files of the workspace (up to 5), visible to any member."""
    membership = _require_member(workspace_id, current_user, db)
    ws = db.get(Workspace, workspace_id)
    is_admin = membership.role == "admin" or ws.owner_id == current_user.id

    restricted_tables = set() if is_admin else _csv_set(ws.restricted_tables)
    restricted_columns = set() if is_admin else _csv_set(ws.restricted_columns)

    uploads = (
        db.query(CsvUpload)
        .filter(CsvUpload.workspace_id == workspace_id, CsvUpload.user_id.in_(workspace_admin_ids(ws, db)))
        .order_by(CsvUpload.created_at.desc())
        .limit(5)
        .all()
    )
    uploader_ids = {u.user_id for u in uploads}
    names = {u.id: u.name for u in db.query(User).filter(User.id.in_(uploader_ids)).all()} if uploader_ids else {}

    tables, hidden_tables = [], 0
    for upload in uploads:
        stem = upload.filename.rsplit(".", 1)[0].lower()
        if restricted_tables & {upload.table_name.lower(), upload.filename.lower(), stem}:
            hidden_tables += 1
            continue

        columns, pk, reasoning = _describe_upload(upload, rejudge=False)
        if not columns:
            continue
        if restricted_columns:
            columns = [c for c in columns if c["name"].lower() not in restricted_columns]
            if pk and pk.lower() in restricted_columns:
                pk = None
        tables.append(_table_payload(
            upload, columns, pk, reasoning, names.get(upload.user_id, "Unknown"), current_user.id
        ))

    # Automatically resolve cross-table Foreign Key relationships
    tables = resolve_cross_table_foreign_keys(tables, app_engine)

    first = tables[0] if tables else None
    return {
        "workspace": {"id": ws.id, "name": ws.name, "role": "admin" if is_admin else membership.role},
        "id": first["upload_id"] if first else None,
        "schema": "workspace_files" if first else None,
        "is_uploaded_file": bool(first),
        "filename": first["filename"] if first else None,
        "table_name": first["name"] if first else None,
        "row_count": sum(t["row_count"] or 0 for t in tables) if first else None,
        "uploaded_at": first["uploaded_at"] if first else None,
        "hidden_tables": hidden_tables,
        "tables": tables,
    }


@router.post("/refresh")
def refresh_schema(current_user: User = Depends(get_current_user)):
    """Call this after uploading or deleting a CSV file."""
    refresh_schema_cache()
    return {"status": "refreshed"}
