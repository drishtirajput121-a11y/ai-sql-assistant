"""
Settings API — read / update user preferences stored in the app's SQLite DB.

These preferences are APPLIED, not just stored:
  theme                        -> frontend (light / dark, every page)
  max_rows                     -> executor: caps rows returned (also caps a model-written LIMIT)
  default_chart_type           -> chart_selector: "bar" | "line" | "table"
  show_sql_by_default          -> frontend: SQL block expanded or collapsed
  show_explanation_by_default  -> frontend: explanation expanded or collapsed
  database_display_name        -> frontend: "Connected to <name>" in the top bar
"""

from types import SimpleNamespace
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.auth.deps import get_current_user
from app.db.session import get_app_db
from app.db.models import User, UserSettings

router = APIRouter(prefix="/api/settings", tags=["settings"])

MIN_ROWS, MAX_ROWS = 1, 10000
CHART_TYPES = ("bar", "line", "table")
THEMES = ("light", "dark")


class SettingsPayload(BaseModel):
    theme: Literal["light", "dark"] = "light"
    max_rows: int = Field(1000, ge=MIN_ROWS, le=MAX_ROWS)
    default_chart_type: Literal["bar", "line", "table"] = "bar"
    show_sql_by_default: bool = True
    show_explanation_by_default: bool = True
    database_display_name: str = Field("PostgreSQL", min_length=1, max_length=40)

    @field_validator("database_display_name")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Database display name can't be empty.")
        return v


def _get_or_create(db: Session, user_id: str = "default") -> "UserSettings":
    row = db.query(UserSettings).filter(UserSettings.user_id == user_id).first()
    if row is None:
        row = UserSettings(user_id=user_id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def _clean(row: "UserSettings") -> dict:
    """Row -> safe values (an older / hand-edited row can't hand the UI garbage)."""
    return {
        "theme": row.theme if row.theme in THEMES else "light",
        "max_rows": min(MAX_ROWS, max(MIN_ROWS, row.max_rows or 1000)),
        "default_chart_type": row.default_chart_type if row.default_chart_type in CHART_TYPES else "bar",
        "show_sql_by_default": bool(row.show_sql_by_default),
        "show_explanation_by_default": bool(row.show_explanation_by_default),
        "database_display_name": (row.database_display_name or "PostgreSQL").strip() or "PostgreSQL",
    }


def get_user_prefs(db: Session, user_id: str = "default") -> SimpleNamespace:
    """What the query pipeline uses (routes_query): the user's cleaned preferences."""
    return SimpleNamespace(**_clean(_get_or_create(db, user_id)))


@router.get("")
def get_settings(user: User = Depends(get_current_user), db: Session = Depends(get_app_db)):
    return _clean(_get_or_create(db, user.id))


@router.put("")
def update_settings(
    payload: SettingsPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_app_db),
):
    row = _get_or_create(db, user.id)
    row.theme = payload.theme
    row.max_rows = payload.max_rows
    row.default_chart_type = payload.default_chart_type
    row.show_sql_by_default = payload.show_sql_by_default
    row.show_explanation_by_default = payload.show_explanation_by_default
    row.database_display_name = payload.database_display_name
    db.commit()
    db.refresh(row)
    return {"status": "updated", **_clean(row)}
