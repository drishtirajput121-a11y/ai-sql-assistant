"""
Query History API.

  GET    /api/history?session_id=&q=&status=&limit=&offset=   list (search + filter + paginate)
  GET    /api/history/stats?session_id=                       totals for the page header
  GET    /api/history/{id}?session_id=                        one entry
  DELETE /api/history/{id}?session_id=                        hide one entry
  DELETE /api/history?session_id=                             hide every entry for the session

Deletes are SOFT (is_deleted flag) so the daily rate limit can't be reset by
clearing history — see db/models.py and routes_rate_limit.get_daily_count.
"""

from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.db.models import QueryHistory
from app.db.session import get_app_db
from app.schemas.history import HistoryItem, HistoryListResponse, HistoryStats

router = APIRouter(prefix="/api/history", tags=["history"])

StatusFilter = Literal["all", "success", "blocked"]


def _visible(db: Session, session_id: str, workspace_id: Optional[str] = None):
    """Base query: entries that haven't been deleted for this session or workspace."""
    query = db.query(QueryHistory).filter(
        QueryHistory.is_deleted == False,  # noqa: E712 — SQLAlchemy needs ==, not `is`
    )
    if workspace_id:
        return query.filter(QueryHistory.workspace_id == workspace_id)
    return query.filter(QueryHistory.session_id == session_id)


def _escape_like(term: str) -> str:
    # Treat % and _ typed by the user literally instead of as wildcards.
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get("", response_model=HistoryListResponse)
def list_history(
    session_id: str = "default",
    workspace_id: Optional[str] = None,
    q: Optional[str] = None,
    status: StatusFilter = "all",
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_app_db),
):
    query = _visible(db, session_id, workspace_id=workspace_id)

    if q and q.strip():
        query = query.filter(
            QueryHistory.question.ilike(f"%{_escape_like(q.strip())}%", escape="\\")
        )
    if status == "success":
        query = query.filter(QueryHistory.is_blocked == False)  # noqa: E712
    elif status == "blocked":
        query = query.filter(QueryHistory.is_blocked == True)  # noqa: E712

    total = query.count()
    rows = (
        query.order_by(desc(QueryHistory.created_at))
        .offset(offset)
        .limit(limit)
        .all()
    )
    return HistoryListResponse(
        items=[HistoryItem.model_validate(r) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


# NOTE: /stats must be declared BEFORE /{history_id}, otherwise FastAPI would
# treat the word "stats" as a history id.
@router.get("/stats", response_model=HistoryStats)
def history_stats(
    session_id: str = "default",
    workspace_id: Optional[str] = None,
    db: Session = Depends(get_app_db),
):
    base = _visible(db, session_id, workspace_id=workspace_id)
    total = base.count()
    blocked = base.filter(QueryHistory.is_blocked == True).count()  # noqa: E712
    avg_query = db.query(func.avg(QueryHistory.execution_time_ms)).filter(
        QueryHistory.is_deleted == False,  # noqa: E712
        QueryHistory.is_blocked == False,  # noqa: E712
        QueryHistory.execution_time_ms.isnot(None),
    )
    if workspace_id:
        avg_query = avg_query.filter(QueryHistory.workspace_id == workspace_id)
    else:
        avg_query = avg_query.filter(QueryHistory.session_id == session_id)
    avg_ms = avg_query.scalar()
    return HistoryStats(
        total=total,
        successful=total - blocked,
        blocked=blocked,
        avg_execution_ms=round(avg_ms, 1) if avg_ms is not None else None,
    )


@router.get("/{history_id}", response_model=HistoryItem)
def get_history_item(
    history_id: str,
    session_id: Optional[str] = None,
    db: Session = Depends(get_app_db),
):
    query = db.query(QueryHistory).filter(
        QueryHistory.id == history_id,
        QueryHistory.is_deleted == False,  # noqa: E712
    )
    # When the client says whose session it is, don't hand out someone else's entry.
    if session_id:
        query = query.filter(QueryHistory.session_id == session_id)
    row = query.first()
    if row is None:
        raise HTTPException(status_code=404, detail="History item not found.")
    return HistoryItem.model_validate(row)


@router.delete("/{history_id}")
def delete_history_item(
    history_id: str,
    session_id: str,  # required: you can only delete your own entries
    db: Session = Depends(get_app_db),
):
    row = (
        _visible(db, session_id).filter(QueryHistory.id == history_id).first()
    )
    if row is None:
        raise HTTPException(status_code=404, detail="History item not found.")
    row.is_deleted = True
    db.commit()
    return {"status": "deleted", "id": history_id}


@router.delete("")
def clear_history(session_id: str, db: Session = Depends(get_app_db)):
    deleted = _visible(db, session_id).update(
        {QueryHistory.is_deleted: True}, synchronize_session=False
    )
    db.commit()
    return {"status": "cleared", "deleted": deleted}
