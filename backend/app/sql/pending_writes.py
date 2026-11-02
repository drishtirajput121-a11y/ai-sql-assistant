"""
Holds write statements that are waiting for the user's Yes / No.

WHY THE SERVER STORES THE SQL: when the user clicks "Yes", the browser sends
only a random one-time token. The statement that runs is the one stored here —
never SQL supplied by the client — so nobody can approve one statement and
smuggle in another.

Each entry is: single-use, tied to the session that asked, and expires after
settings.write_confirmation_ttl_seconds. In-memory like conversation_memory.py
(fine for one process; use Redis if you run several workers).
"""

import secrets
import threading
import time
from dataclasses import dataclass

from app.config import settings


@dataclass
class PendingWrite:
    token: str
    session_id: str
    sql: str
    statement_type: str
    tables: list[str]
    history_id: str
    created_at: float
    kind: str = "single"  # "single" = the statement as asked; "cascade" = also delete dependent rows


_lock = threading.Lock()
_pending: dict[str, PendingWrite] = {}


def _purge_expired(now: float) -> None:
    ttl = settings.write_confirmation_ttl_seconds
    for token in [t for t, p in _pending.items() if now - p.created_at > ttl]:
        del _pending[token]


def create(
    session_id: str, sql: str, statement_type: str, tables: list[str], history_id: str, kind: str = "single"
) -> PendingWrite:
    now = time.time()
    entry = PendingWrite(
        token=secrets.token_urlsafe(24),
        session_id=session_id,
        sql=sql,
        statement_type=statement_type,
        tables=tables,
        history_id=history_id,
        created_at=now,
        kind=kind,
    )
    with _lock:
        _purge_expired(now)
        _pending[entry.token] = entry
    return entry


def take(token: str, session_id: str) -> PendingWrite | None:
    """Single-use: removes and returns the entry, or None if it's unknown,
    expired, or belongs to a different session."""
    now = time.time()
    with _lock:
        _purge_expired(now)
        entry = _pending.get(token)
        if entry is None or entry.session_id != session_id:
            return None
        del _pending[token]
        return entry


def is_pending(token: str, session_id: str) -> bool:
    now = time.time()
    with _lock:
        _purge_expired(now)
        entry = _pending.get(token)
        return entry is not None and entry.session_id == session_id
