from datetime import datetime
from typing import Optional
from pydantic import BaseModel


class HistoryItem(BaseModel):
    id: str
    question: str
    generated_sql: Optional[str]
    is_blocked: bool
    chart_type: Optional[str]
    rows_returned: Optional[int]
    execution_time_ms: Optional[float]
    created_at: datetime

    model_config = {"from_attributes": True}


class HistoryListResponse(BaseModel):
    items: list[HistoryItem]
