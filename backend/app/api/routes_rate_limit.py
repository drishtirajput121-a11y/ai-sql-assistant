"""
Rate-limit info endpoint — lets the frontend query how many of the
100 daily queries the user has consumed, and when the quota resets.
"""

from datetime import datetime, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.db.session import get_app_db
from app.db.models import QueryHistory

router = APIRouter(prefix="/api/rate-limit", tags=["rate-limit"])

DAILY_LIMIT = 100


def _today_start() -> datetime:
    """Midnight of the current UTC day."""
    now = datetime.utcnow()
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def get_daily_count(db: Session, session_id: str) -> int:
    """Number of queries this session has run since midnight UTC.

    Deliberately includes soft-deleted history rows — deleting history in the
    UI must not give the user their daily quota back.
    """
    return (
        db.query(func.count(QueryHistory.id))
        .filter(
            QueryHistory.session_id == session_id,
            QueryHistory.created_at >= _today_start(),
        )
        .scalar()
    ) or 0


@router.get("")
def rate_limit_status(session_id: str = "default", db: Session = Depends(get_app_db)):
    used = get_daily_count(db, session_id)
    remaining = max(0, DAILY_LIMIT - used)
    reset_at = _today_start() + timedelta(days=1)
    return {
        "limit": DAILY_LIMIT,
        "used": used,
        "remaining": remaining,
        "reset_at": reset_at.isoformat(),
        "is_limited": remaining <= 0,
    }
