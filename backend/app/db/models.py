"""
ORM models for the app's OWN database — not the user's target database.
These just track what the assistant has done: every query, whether it
was blocked, how long it took, etc.
"""

import uuid
from datetime import datetime

from sqlalchemy import Column, String, Text, Integer, Float, Boolean, DateTime

from app.db.session import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True, default=_uuid)
    name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class QueryHistory(Base):
    __tablename__ = "query_history"

    id = Column(String, primary_key=True, default=_uuid)
    session_id = Column(String, index=True, nullable=False)

    question = Column(Text, nullable=False)
    generated_sql = Column(Text, nullable=True)
    explanation = Column(Text, nullable=True)

    is_blocked = Column(Boolean, default=False)
    block_reason = Column(Text, nullable=True)

    chart_type = Column(String, nullable=True)
    rows_returned = Column(Integer, nullable=True)
    execution_time_ms = Column(Float, nullable=True)

    tables_used = Column(Text, nullable=True)  # comma-separated, for the "RAG picked these tables" demo

    created_at = Column(DateTime, default=datetime.utcnow)

    # Soft delete: "deleting" a history entry hides it from the History UI but
    # keeps the row, so the 100-queries-per-day rate limit (which counts rows in
    # this table) can't be reset by clearing history.
    is_deleted = Column(Boolean, default=False, nullable=False)


class UserSettings(Base):
    __tablename__ = "user_settings"

    user_id = Column(String, primary_key=True, default="default")
    theme = Column(String, default="light")
    max_rows = Column(Integer, default=1000)
    default_chart_type = Column(String, default="bar")
    show_sql_by_default = Column(Boolean, default=True)
    show_explanation_by_default = Column(Boolean, default=True)
    database_display_name = Column(String, default="PostgreSQL")
