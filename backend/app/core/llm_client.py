"""
All calls to the Claude API go through this one wrapper, so:
- the model name and default params live in one place
- swapping providers later (or A/B testing models) means editing one file
- every other module just calls e.g. generate_sql(...) without knowing
  or caring which LLM is behind it
"""

import hashlib
import threading
import time
from collections import OrderedDict

import httpx
from openai import OpenAI

from app.config import settings
from app.core import prompt_templates as prompts

_client = OpenAI(
    base_url="https://openrouter.ai/api/v1",
    api_key=settings.openrouter_api_key,
    timeout=httpx.Timeout(settings.llm_timeout_seconds, connect=5.0),
    max_retries=settings.llm_max_retries,
)


class _TTLCache:
    """Tiny thread-safe LRU cache whose entries also expire."""

    def __init__(self, max_entries: int, ttl_seconds: float):
        self._data: OrderedDict[str, tuple[float, str]] = OrderedDict()
        self._lock = threading.Lock()
        self._max = max_entries
        self._ttl = ttl_seconds

    def get(self, key: str) -> str | None:
        with self._lock:
            hit = self._data.get(key)
            if hit is None:
                return None
            stored_at, value = hit
            if time.monotonic() - stored_at > self._ttl:
                del self._data[key]
                return None
            self._data.move_to_end(key)
            return value

    def put(self, key: str, value: str) -> None:
        if not value:
            return
        with self._lock:
            self._data[key] = (time.monotonic(), value)
            self._data.move_to_end(key)
            while len(self._data) > self._max:
                self._data.popitem(last=False)

    def drop(self, key: str) -> None:
        with self._lock:
            self._data.pop(key, None)


# SQL that was generated, validated AND ran successfully, keyed by everything that went into
# the prompt (question + schema + conversation + hints + model). Same inputs -> same SQL
# (temperature 0), so re-asking costs no LLM call at all.
_sql_cache = _TTLCache(settings.sql_cache_max_entries, settings.sql_cache_ttl_seconds)
# Plain-English explanations depend only on the SQL text.
_explain_cache = _TTLCache(settings.sql_cache_max_entries, 3600)


def sql_cache_key(question: str, schema_context: str, conversation_context: str, hints: str = "") -> str:
    raw = "\x00".join([settings.llm_model, schema_context, conversation_context, hints, question])
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def get_cached_sql(key: str) -> str | None:
    return _sql_cache.get(key)


def cache_sql(key: str, sql: str) -> None:
    _sql_cache.put(key, sql)


def drop_cached_sql(key: str) -> None:
    _sql_cache.drop(key)


def _ask(system_prompt: str, user_message: str, max_tokens: int = 1024, temperature: float = 0.3) -> str:
    response = _client.chat.completions.create(
        model=settings.llm_model,
        max_tokens=max_tokens,
        temperature=temperature,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_message},
        ],
    )
    return (response.choices[0].message.content or "").strip()


def generate_sql(question: str, schema_context: str, conversation_context: str, hints: str = "") -> str:
    system_prompt = prompts.sql_generation_prompt(schema_context, conversation_context, hints)
    # temperature=0: the same question should give the same SQL every time. (The default
    # of ~1.0 made answers vary between runs, which reads as "the AI is inaccurate".)
    raw = _ask(system_prompt, question, max_tokens=700, temperature=0.0)
    return _strip_code_fences(raw)


def repair_sql(question: str, schema_context: str, bad_sql: str, error: str) -> str:
    """One self-correction attempt: show the model its failed SQL + the error."""
    system_prompt = prompts.sql_repair_prompt(schema_context, bad_sql, error)
    raw = _ask(system_prompt, question, max_tokens=700, temperature=0.0)
    return _strip_code_fences(raw)


def explain_query(sql: str) -> str:
    cached = _explain_cache.get(sql)
    if cached is not None:
        return cached
    system_prompt = "You are a helpful assistant that explains SQL queries clearly."
    text = _ask(system_prompt, prompts.explanation_prompt(sql), max_tokens=300)
    _explain_cache.put(sql, text)
    return text


def optimize_query(sql: str, schema_context: str) -> str:
    system_prompt = "You are a PostgreSQL performance tuning expert."
    return _ask(system_prompt, prompts.optimize_prompt(sql, schema_context), max_tokens=400)


def explain_simple(sql: str) -> str:
    system_prompt = "You are a patient SQL teacher explaining to a beginner."
    return _ask(system_prompt, prompts.explain_simple_prompt(sql), max_tokens=400)


def suggest_chart(columns: list[str], sample_row: dict) -> str:
    """Returns the raw formatted text response — parsed by viz/chart_selector.py."""
    system_prompt = "You are a data visualization expert."
    return _ask(system_prompt, prompts.chart_reasoning_prompt(columns, sample_row), max_tokens=150)


def _strip_code_fences(text: str) -> str:
    """LLMs sometimes wrap SQL in ```sql ... ``` even when told not to —
    this strips that defensively rather than trusting the prompt alone."""
    text = text.strip()
    if text.startswith("```"):
        lines = text.split("\n")
        lines = lines[1:]  # drop opening fence (``` or ```sql)
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    return text
