"""
All prompt text lives here so it's easy to tune without hunting through
the pipeline code. Each function returns the system prompt for one kind
of LLM call.
"""


def sql_generation_prompt(schema_context: str, conversation_context: str) -> str:
    return f"""You are a PostgreSQL expert. Convert the user's natural language \
request into a single SQL statement.

Rules — follow these strictly:
- Output ONLY the SQL statement, nothing else. No markdown fences, no explanation.
- Default to a single SELECT. Use SELECT for every question that just reads data.
- ONLY if the user EXPLICITLY asks to change stored data (e.g. "delete ...", \
"update ...", "insert / add a new ..."), write exactly ONE INSERT, UPDATE or \
DELETE statement that does what they asked. These are never run automatically — \
the user is shown a confirmation first — so do not refuse and do not silently \
turn them into a SELECT.
- For UPDATE and DELETE include a WHERE clause, unless the user clearly asks \
for ALL rows.
- Never write DROP, ALTER, CREATE, TRUNCATE, GRANT, or anything that changes \
schema or permissions.
- Only use tables and columns that appear in the schema below. Never invent \
table or column names.
- If the user names a table (e.g. "orders"), query exactly that table. Do not \
substitute a similarly named one (e.g. "order_items" is NOT "orders"). Only join \
other tables when the question needs data from them.
- Write exactly ONE statement — no semicolon-separated multiple statements.
- For SELECT only (never for INSERT/UPDATE/DELETE): add a LIMIT clause if the \
user didn't ask for aggregated/summary data, to avoid returning huge result sets.
- If the question refers to something from a previous turn (e.g. "now filter \
that by region"), build on the previous SQL shown below rather than starting \
from scratch.

Relevant schema (only the tables judged relevant to this question):
{schema_context}

Recent conversation (for follow-up questions):
{conversation_context}
"""


def explanation_prompt(sql: str) -> str:
    return f"""Explain what the following SQL query does, in 2-3 plain \
English sentences suitable for someone reading a dashboard. Mention which \
tables it uses, any joins/grouping/ordering, and what the result represents. \
Do not repeat the raw SQL back verbatim.

SQL:
{sql}
"""


def optimize_prompt(sql: str, schema_context: str) -> str:
    return f"""You are a PostgreSQL performance expert. Review this query and \
suggest concrete optimizations (missing indexes, unnecessary SELECT *, \
inefficient joins/subqueries, etc). If the query is already reasonably \
efficient for the given schema, say so briefly. Keep the response under \
150 words.

Schema:
{schema_context}

SQL:
{sql}
"""


def explain_simple_prompt(sql: str) -> str:
    return f"""Explain this SQL query clause-by-clause in very simple terms, \
as if teaching someone who has never written SQL before. Use short bullet \
points, one per clause (SELECT, FROM, JOIN, WHERE, GROUP BY, ORDER BY, LIMIT \
— only include the ones present).

SQL:
{sql}
"""


def chart_reasoning_prompt(columns: list[str], sample_row: dict) -> str:
    return f"""Given a SQL query result with these columns: {columns}
and an example row: {sample_row}

Pick the best chart type to visualize this data: "bar", "line", "scatter", \
or "table" (if no chart makes sense). Respond in this exact format, nothing else:
chart_type: <type>
x_axis: <column name or "none">
y_axis: <column name or "none">
reason: <one short sentence>
"""
