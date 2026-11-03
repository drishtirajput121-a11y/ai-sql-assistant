from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_app_db
from app.db.models import CsvUpload
from app.sql.schema_introspector import get_schema, refresh_schema_cache

router = APIRouter(prefix="/api/schema", tags=["schema"])


@router.get("")
def get_database_schema(db: Session = Depends(get_app_db)):
    """Returns schema ONLY for the currently uploaded CSV file.
    When no file has been uploaded, returns an empty table list —
    no default database tables are ever shown here.
    """
    active_upload = db.query(CsvUpload).order_by(CsvUpload.created_at.desc()).first()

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

    # File uploaded — fetch its schema from app_engine
    schema = get_schema()
    upload_table = schema.get(active_upload.table_name)

    if not upload_table:
        # Table record exists but the physical table was dropped — treat as no file
        return {
            "schema": None,
            "is_uploaded_file": False,
            "filename": None,
            "table_name": None,
            "row_count": None,
            "uploaded_at": None,
            "tables": [],
        }

    return {
        "schema": "uploaded_file",
        "is_uploaded_file": True,
        "filename": active_upload.filename,
        "table_name": active_upload.table_name,
        "row_count": active_upload.row_count,
        "uploaded_at": active_upload.created_at.isoformat() if active_upload.created_at else None,
        "tables": [
            {
                "name": upload_table.name,
                "display_name": active_upload.filename,
                "row_count": active_upload.row_count,
                "columns": [
                    {
                        "name": col.name,
                        "type": col.type,
                        "tag": None,
                    }
                    for col in upload_table.columns
                ],
            }
        ],
    }


@router.post("/refresh")
def refresh_schema():
    """Call this after uploading or deleting a CSV file."""
    refresh_schema_cache()
    return {"status": "refreshed"}
