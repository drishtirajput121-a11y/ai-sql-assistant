# AI SQL Assistant — Backend

FastAPI backend implementing: natural language → SQL generation (with
RAG-based schema retrieval), safety validation, read-only execution,
automatic chart selection, conversational context, and query history.

## Quick start (Docker — recommended for the demo)

```bash
cp .env.example .env
# edit .env and set OPENROUTER_API_KEY

docker compose up --build
```

This starts Postgres (seeded with a 12-table demo e-commerce schema —
see `seed/`) and the backend together. API available at
`http://localhost:8000`, interactive docs at `http://localhost:8000/docs`.

## Quick start (without Docker)

You'll need a Postgres instance running locally.

```bash
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt

# Load the demo schema + read-only role into your local Postgres:
psql -U your_admin_user -d your_db -f seed/01_schema_and_seed_data.sql
psql -U your_admin_user -d your_db -f seed/02_readonly_role.sql

cp .env.example .env
# edit .env: set OPENROUTER_API_KEY and TARGET_DATABASE_URL

uvicorn app.main:app --reload
```

## How a request flows through the pipeline

`POST /api/query` with `{ "message": "...", "session_id": "..." }` does,
in order:

1. **`context/conversation_memory.py`** — pulls the last few turns for
   this session, so follow-up questions ("now filter by region") work
2. **`rag/retriever.py`** — embeds the question, compares against
   cached table embeddings (`rag/embeddings.py`), returns the top-k
   most relevant tables instead of dumping the whole schema into the prompt
3. **`sql/generator.py`** — calls the LLM (`core/llm_client.py`) with
   only those tables + the conversation context, gets back SQL
4. **`sql/validator.py`** — parses the SQL with `sqlglot` and rejects
   anything that isn't a single, safe, whitelisted-table `SELECT`
   — **this is a deterministic check, not an LLM call**, by design
5. **`sql/executor.py`** — runs the validated SQL against Postgres
   through a **read-only role** (`seed/02_readonly_role.sql`), with a
   forced `SET TRANSACTION READ ONLY`, a `LIMIT`, and a statement timeout
6. **`viz/chart_selector.py`** — picks bar/line/scatter/table based on
   column types and row count
7. Everything is saved to `query_history` (the app's own SQLite/Postgres
   table, separate from the target database) and returned to the frontend

## Other endpoints

- `GET /api/schema` — introspected schema, feeds the frontend's Database
  Schema panel
- `POST /api/schema/refresh` — re-reads the schema + re-embeds tables,
  call this after altering the target database's structure
- `GET /api/history?session_id=...` — recent queries for the Query
  History panel
- `POST /api/optimize` — powers the "Optimize Query" button
- `POST /api/explain-simple` — powers the "Explain in Simple Terms" button

## Why these specific choices

- **No LangChain** — raw OpenRouter/OpenAI API calls + hand-written retrieval.
  Slightly more code, but every piece is something you wrote and can
  explain line-by-line in a viva, rather than "the framework does that part."
- **Local embeddings (`sentence-transformers`)**, not a paid embeddings
  API — free, offline, no extra API key to manage, good enough for
  comparing short schema descriptions.
- **Security validation is NOT an LLM call.** Deliberately deterministic
  (`sqlglot` AST checks + a real read-only DB role) rather than asking
  the AI "is this query safe?" — an LLM judging its own safety is not
  something you want to rely on.
- **Two separate databases**: the app's own `query_history` table lives
  separately from the target database you're querying, so the app's
  bookkeeping never touches (or risks) the user's actual data.

## Connecting the frontend

The frontend's `handleSend` in `App.jsx` should call:

```js
const res = await fetch("http://localhost:8000/api/query", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ message, session_id: "default" }),
});
const data = await res.json();
```

`data` matches the shape of `QueryResponse` in `app/schemas/query.py` —
map its fields onto the props each frontend card already expects
(`SQLBlock`, `ResultsTable`, `ResultsChart`, `QueryDetailsCard`, etc.)
instead of the mock data currently in `mockData.js`.
