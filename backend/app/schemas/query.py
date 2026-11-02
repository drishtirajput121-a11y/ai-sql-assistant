from typing import Any, Optional
from pydantic import BaseModel


class QueryRequest(BaseModel):
    message: str
    session_id: str = "default"  # tie follow-up questions together
    workspace_id: Optional[str] = None


class ChartConfig(BaseModel):
    chart_type: str  # "bar" | "line" | "table"  (the user's default from Settings, if the data allows it)
    x_key: Optional[str] = None
    y_key: Optional[str] = None
    reason: Optional[str] = None  # short human-readable "why this chart"
    # x_key / y_key are set whenever the result CAN be charted — even when chart_type is
    # "table" — so the UI can offer a Bar / Line / Table switcher on every chartable result.


class ValidationResult(BaseModel):
    passed: bool
    message: str


class QueryDetails(BaseModel):
    database: str
    execution_time_ms: float
    rows_returned: int
    query_type: str = "Read Only"


class WriteConfirmation(BaseModel):
    """Present when the generated SQL changes data and is waiting for Yes / No."""
    token: str                           # one-time id the browser sends back
    statement_type: str                  # "INSERT" | "UPDATE" | "DELETE"
    tables: list[str]
    estimated_rows: Optional[int] = None  # None = couldn't be determined
    affects_all_rows: bool = False       # UPDATE/DELETE without a real WHERE
    write_enabled: bool = True           # False = server has no write role configured
    expires_in_seconds: int = 300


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
    confirmation: Optional[WriteConfirmation] = None  # set => NOT executed yet, ask the user
    rows_affected: Optional[int] = None               # set => a confirmed write just ran
    breakdown: Optional[list[dict[str, Any]]] = None  # [{table, rows}] when dependents were deleted too


class QueryErrorResponse(BaseModel):
    error: str
    detail: str


class ConfirmRequest(BaseModel):
    token: str
    session_id: str = "default"
    confirm: bool  # True = "Yes, run it", False = "No, cancel"
