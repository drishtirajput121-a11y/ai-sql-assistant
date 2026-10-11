"""
Tracks recent turns per session so follow-up questions like "now filter
that by region" can build on the PREVIOUS GENERATED SQL, not just the
previous sentence of chat text.

In-memory dict for simplicity — fine for a single-process college demo.
If you deploy with multiple backend workers, swap this for Redis
(same interface: get/append/clear keyed by session_id) so all workers
share the same context.
"""

from dataclasses import dataclass, field
from collections import defaultdict

MAX_TURNS_KEPT = 5


@dataclass
class Turn:
    question: str
    sql: str


_sessions: dict[str, list[Turn]] = defaultdict(list)


def get_history(session_id: str) -> list[Turn]:
    return _sessions[session_id]


def add_turn(session_id: str, question: str, sql: str) -> None:
    history = _sessions[session_id]
    history.append(Turn(question=question, sql=sql))
    # keep only the most recent N turns so prompts don't grow unbounded
    if len(history) > MAX_TURNS_KEPT:
        del history[0 : len(history) - MAX_TURNS_KEPT]


def clear_session(session_id: str) -> None:
    _sessions.pop(session_id, None)


def format_history_for_prompt(session_id: str) -> str:
    """Turns the last few (question, sql) pairs into text the LLM can use
    as context for follow-up questions."""
    history = get_history(session_id)
    if not history:
        return "No previous queries in this conversation."

    lines = []
    for i, turn in enumerate(history, start=1):
        lines.append(f"{i}. User asked: \"{turn.question}\"\n   Generated SQL: {turn.sql}")
    return "\n".join(lines)
