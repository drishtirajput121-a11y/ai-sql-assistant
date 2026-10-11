"""
Settings API — read / update user preferences stored in the app's SQLite DB.
The frontend Settings page reads these and lets the user toggle values.
"""

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.db.session import get_app_db
from app.db.models import UserSettings

router = APIRouter(prefix="/api/settings", tags=["settings"])


class SettingsPayload(BaseModel):
    theme: str = "dark"
    max_rows: int = 1000
    default_chart_type: str = "bar"
    show_sql_by_default: bool = True
    show_explanation_by_default: bool = True
    database_display_name: str = "PostgreSQL"


def _get_or_create(db: Session, user_id: str = "default") -> "UserSettings":
    row = db.query(UserSettings).filter(UserSettings.user_id == user_id).first()
    if row is None:
        row = UserSettings(user_id=user_id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


@router.get("")
def get_settings(user_id: str = "default", db: Session = Depends(get_app_db)):
    row = _get_or_create(db, user_id)
    return {
        "theme": row.theme,
        "max_rows": row.max_rows,
        "default_chart_type": row.default_chart_type,
        "show_sql_by_default": row.show_sql_by_default,
        "show_explanation_by_default": row.show_explanation_by_default,
        "database_display_name": row.database_display_name,
    }


@router.put("")
def update_settings(
    payload: SettingsPayload,
    user_id: str = "default",
    db: Session = Depends(get_app_db),
):
    row = _get_or_create(db, user_id)
    row.theme = payload.theme
    row.max_rows = payload.max_rows
    row.default_chart_type = payload.default_chart_type
    row.show_sql_by_default = payload.show_sql_by_default
    row.show_explanation_by_default = payload.show_explanation_by_default
    row.database_display_name = payload.database_display_name
    db.commit()
    db.refresh(row)
    return {"status": "updated"}
