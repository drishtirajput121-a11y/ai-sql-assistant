from datetime import datetime, timezone
from typing import Optional

from pydantic import BaseModel, field_serializer, field_validator


class HistoryItem(BaseModel):
    id: str
    question: str
    generated_sql: Optional[str] = None
    explanation: Optional[str] = None
    is_blocked: bool = False
    block_reason: Optional[str] = None
    chart_type: Optional[str] = None
    rows_returned: Optional[int] = None
    execution_time_ms: Optional[float] = None
    tables_used: list[str] = []
    workspace_id: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}

    @field_validator("tables_used", mode="before")
    @classmethod
    def _split_tables(cls, v):
        # Stored as a comma-separated string in SQLite; the API returns a list.
        if v is None or v == "":
            return []
        if isinstance(v, str):
            return [t.strip() for t in v.split(",") if t.strip()]
        return v

    @field_serializer("created_at")
    def _as_utc_iso(self, v: datetime) -> str:
        # created_at is stored as naive UTC (datetime.utcnow). Without an
        # explicit offset, browsers parse "2026-10-28T09:05:00" as LOCAL time
        # and every timestamp is off by the user's UTC offset.
        if v.tzinfo is None:
            v = v.replace(tzinfo=timezone.utc)
        return v.isoformat()


class HistoryListResponse(BaseModel):
    items: list[HistoryItem]
    total: int = 0      # total rows matching the filters (ignoring limit/offset)
    limit: int = 20
    offset: int = 0


class HistoryStats(BaseModel):
    total: int
    successful: int
    blocked: int
    avg_execution_ms: Optional[float] = None
