from typing import Any, Optional
from pydantic import BaseModel


class QueryRequest(BaseModel):
    message: str
    session_id: str = "default"  # tie follow-up questions together


class ChartConfig(BaseModel):
    chart_type: str  # "bar" | "line" | "scatter" | "table"
    x_key: Optional[str] = None
    y_key: Optional[str] = None
    reason: Optional[str] = None  # short human-readable "why this chart"


class ValidationResult(BaseModel):
    passed: bool
    message: str


class QueryDetails(BaseModel):
    database: str
    execution_time_ms: float
    rows_returned: int
    query_type: str = "Read Only"


class QueryResponse(BaseModel):
    intro: str
    sql: str
    validation: ValidationResult
    columns: list[str]
    rows: list[dict[str, Any]]
    chart: ChartConfig
    explanation: str
    details: QueryDetails
    tables_used: list[str]  # which tables RAG retrieval picked
    history_id: str


class QueryErrorResponse(BaseModel):
    error: str
    detail: str
