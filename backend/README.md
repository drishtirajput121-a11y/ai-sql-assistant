# AI SQL Assistant — Backend

FastAPI service: natural language → SQL, safety validation, read-only execution, automatic chart
selection, conversation memory and query history. **Deployment and local-run instructions are in the
[root README](../README.md).**

## How a request flows (`POST /api/query`)

1. `context/conversation_memory.py` — last few turns of this session, so follow-ups ("now filter by city") work
2. `rag/retriever.py` + `rag/lexical.py` — typo-tolerant matching of the question to table names
3. `sql/generator.py` — builds the prompt and calls the LLM (`core/llm_client.py`)
4. `sql/validator.py` — `sqlglot` AST check: a single safe `SELECT` on known tables, otherwise blocked
5. `sql/executor.py` — runs it as the **read-only role**, in a `READ ONLY` transaction, with a `LIMIT` and a statement timeout
6. `viz/chart_selector.py` — picks bar / line / scatter / table
7. Everything is saved to `query_history` in the **app database** (separate from the data being queried)

## Endpoints

- `POST /api/auth/signup`, `POST /api/auth/login` — public; everything else needs the login token
- `POST /api/query` — ask a question
- `POST /api/query/confirm` — run a confirmed INSERT/UPDATE/DELETE (only if `WRITE_DATABASE_URL` is set)
- `GET /api/schema`, `POST /api/schema/refresh` — introspected schema
- `GET /api/history`, `GET /api/samples`, `GET/PUT /api/settings`, `GET /api/rate-limit`
- `POST /api/explain`, `POST /api/optimize`, `POST /api/explain-simple`
- `GET /health` — used by Render's health check

Interactive docs: `/docs`.

## Design choices

- **No LangChain, no embedding model** — raw OpenAI-compatible calls plus plain name matching. The whole backend
  installs in seconds and runs comfortably in 512 MB of RAM (a local embedding model needs PyTorch and would not).
- **Safety is not an LLM call** — `sqlglot` checks plus a real read-only database role.
- **Two databases** — the app's own tables never share a database with the data users can query.
