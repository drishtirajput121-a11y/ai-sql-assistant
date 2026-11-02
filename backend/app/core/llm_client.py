"""
All calls to the Claude API go through this one wrapper, so:
- the model name and default params live in one place
- swapping providers later (or A/B testing models) means editing one file
- every other module just calls e.g. generate_sql(...) without knowing
  or caring which LLM is behind it
"""

from openai import OpenAI

from app.config import settings
from app.core import prompt_templates as prompts

_client = OpenAI(
    base_url="https://openrouter.ai/api/v1",
    api_key=settings.openrouter_api_key,
)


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
    system_prompt = "You are a helpful assistant that explains SQL queries clearly."
    return _ask(system_prompt, prompts.explanation_prompt(sql), max_tokens=300)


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
