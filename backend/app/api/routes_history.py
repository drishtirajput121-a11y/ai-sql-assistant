from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.db.session import get_app_db
from app.db.models import QueryHistory
from app.schemas.history import HistoryItem, HistoryListResponse

router = APIRouter(prefix="/api/history", tags=["history"])


@router.get("", response_model=HistoryListResponse)
def list_history(session_id: str = "default", limit: int = 20, db: Session = Depends(get_app_db)):
    rows = (
        db.query(QueryHistory)
        .filter(QueryHistory.session_id == session_id)
        .order_by(desc(QueryHistory.created_at))
        .limit(limit)
        .all()
    )
    return HistoryListResponse(items=[HistoryItem.model_validate(r) for r in rows])


@router.get("/{history_id}", response_model=HistoryItem)
def get_history_item(history_id: str, db: Session = Depends(get_app_db)):
    row = db.query(QueryHistory).filter(QueryHistory.id == history_id).first()
    if row is None:
        raise HTTPException(status_code=404, detail="History item not found.")
    return HistoryItem.model_validate(row)
