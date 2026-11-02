# AI SQL Assistant

Ask questions about a database in plain English. The app turns them into SQL, checks the SQL
is safe, runs it on a read-only connection, and shows the results as a table or chart.

| Part | Tech | Hosted on |
|------|------|-----------|
| `frontend/` | React, Vite, Tailwind, Recharts | **Vercel** |
| `backend/`  | FastAPI, SQLAlchemy, sqlglot, OpenRouter (LLM) | **Render** |
| Database    | PostgreSQL | **Neon** |

```
Browser ──► Vercel (React) ──► Render (FastAPI) ──► Neon: sample_db  (read-only role, the data you query)
                                      │
                                      └──────────► Neon: app_db     (users, query history, settings)
```

---

## Deploy

Do the steps in order: **Neon → Render → Vercel → one CORS fix**. Push this project to a GitHub repo first.

### 1. Neon (database)

1. Create a project at [neon.tech](https://neon.tech). Pick the region closest to your Render region.
2. **Create two databases** in the project (Console → *Databases* → *New database*):
   - `sample_db` — the demo shop data users will query
   - `app_db` — the app's own tables (users, history). Keep it separate: the assistant can read everything
     in `sample_db`, so user accounts must not live there.
3. Open the **SQL Editor**, select `sample_db`, and run these files from `backend/seed/` one after another
   (paste each file's contents):
   1. `01_schema_and_seed_data.sql` — creates 12 tables with dummy data
      (300 customers, 300 orders, ~750 order items, 300 payments, 300 reviews, 300 addresses…)
   2. `02_readonly_role.sql` — creates `readonly_user`. **Change the password in the file first.**
   3. `03_write_role.sql` *(optional)* — only if you want the assistant to be able to INSERT/UPDATE/DELETE
      after the user confirms. Change its password first too.
4. Copy a connection string from Console → *Connect* (the pooled or the direct one both work). You need up to
   three, all ending in `?sslmode=require`:

   | Used for | User | Database |
   |----------|------|----------|
   | `TARGET_DATABASE_URL` | `readonly_user` (the password you set) | `sample_db` |
   | `APP_DATABASE_URL` | your Neon owner user | `app_db` |
   | `WRITE_DATABASE_URL` *(optional)* | `writer_user` | `sample_db` |

   Take the host from Neon's string and swap the user, password and database name, e.g.
   `postgresql://readonly_user:YOUR_PASSWORD@ep-xxxx.ap-southeast-1.aws.neon.tech/sample_db?sslmode=require`

### 2. Render (backend)

1. Get an API key at [openrouter.ai/keys](https://openrouter.ai/keys).
2. Render dashboard → **New → Blueprint** → select your GitHub repo. It reads `render.yaml`.
   (Prefer manual? New → Web Service, Root Directory `backend`, Build `pip install -r requirements.txt`,
   Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, and add `PYTHON_VERSION=3.11.9`.)
3. Fill in the environment variables Render asks for:

   | Variable | Value |
   |----------|-------|
   | `TARGET_DATABASE_URL` | Neon string for `readonly_user` / `sample_db` |
   | `APP_DATABASE_URL` | Neon string for the owner / `app_db` |
   | `WRITE_DATABASE_URL` | *(optional)* Neon string for `writer_user`, or leave empty |
   | `OPENROUTER_API_KEY` | your OpenRouter key |
   | `FRONTEND_ORIGIN` | put `http://localhost:5173` for now — you'll change it in step 4 |
   | `JWT_SECRET_KEY` | generated automatically by the blueprint |

4. Deploy. When it's live, open `https://<your-service>.onrender.com/health` — you should see `{"status":"ok"}`.

> **Free tier note:** Render's free instances sleep after ~15 minutes without traffic, so the first request after a
> break takes 30–60 seconds. That's normal. Neon free databases also pause when idle and wake up automatically.

### 3. Vercel (frontend)

1. Vercel → **Add New → Project** → import the same repo.
2. Set **Root Directory** to `frontend`. Framework preset: Vite (auto-detected).
3. Add an environment variable: `VITE_API_URL` = `https://<your-service>.onrender.com` (no trailing slash).
4. Deploy. `frontend/vercel.json` makes page refreshes on routes like `/new-query` work.

### 4. Allow your frontend in the backend (CORS)

In Render → your service → **Environment**, set `FRONTEND_ORIGIN` to your Vercel URL
(e.g. `https://ai-sql-assistant.vercel.app`, no trailing slash). Several origins can be comma-separated.
Render redeploys automatically. Open the Vercel site, sign up, and ask *"Top 5 customers by total order amount"*.

### Troubleshooting

| Symptom | Fix |
|---------|-----|
| Browser console says `CORS` / "Failed to fetch" | `FRONTEND_ORIGIN` on Render must equal the exact Vercel URL (https, no trailing slash). Redeploy after changing. |
| Login says it can't reach the server | `VITE_API_URL` missing or wrong in Vercel. Env vars are baked in at build time — **redeploy** after changing. |
| Render build/start fails on a DB error | Check the connection strings end with `?sslmode=require` and the password matches the role you created. |
| First request very slow | Free-tier cold start (see note above). |
| Schema panel is empty | `TARGET_DATABASE_URL` points to the wrong database, or `02_readonly_role.sql` wasn't run on `sample_db`. |
| Want a fresh demo database | Re-run `01_schema_and_seed_data.sql` (it drops and recreates the tables), then `02_`/`03_` again. |

---

## Run locally

**With Docker** (Postgres + backend):

```bash
cp backend/.env.example backend/.env      # set OPENROUTER_API_KEY
docker compose up --build                 # API on http://localhost:8000 (docs at /docs)

cd frontend && npm install && npm run dev # http://localhost:5173
```

**Without Docker:** create a local Postgres database, run the three files in `backend/seed/` on it, then:

```bash
cd backend
python -m venv venv && source venv/bin/activate     # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                                 # fill in OPENROUTER_API_KEY and the DB URLs
uvicorn app.main:app --reload
```

Tests: `cd backend && pytest -q` and `cd frontend && node scripts/test-csv.mjs`.

---

## How it works

1. **Table picking** — typo-tolerant name matching (`backend/app/rag/lexical.py`), so "ordersa" finds `orders`
   and `orders` beats `order_items`. With ≤15 tables the model sees every table (best matches first).
2. **SQL generation** — an LLM call at `temperature=0`, so the same question gives the same SQL. Repeat questions
   are served from a cache.
3. **Validation** — `sqlglot` parses the SQL; anything that isn't a single, safe `SELECT` on known tables is blocked.
   This is deterministic code, not an LLM judgment.
4. **Execution** — runs as the read-only database role inside a `READ ONLY` transaction with a row limit and a
   statement timeout. Even a validator bug can't write data.
5. **Self-repair** — if Postgres rejects the SQL, the model sees the error and retries once.
6. **Charts** — the best chart type is chosen from the result's column types and size.
7. **Data changes** (optional) — "delete…/update…" requests are validated, shown for confirmation, and only run
   through the separate `writer_user` role after the user clicks Yes.

## Project layout

```
backend/
  app/api/      HTTP routes (auth, query, history, schema, write, settings, …)
  app/sql/      generator, validator, executor, schema introspection
  app/rag/      table matching        app/core/   LLM client + prompts
  app/auth/     login (JWT)           app/db/     engines + app-database models
  seed/         schema + 300-row dummy data, DB roles, generate_seed_data.py
  tests/
frontend/
  src/pages/    screens              src/components/   UI pieces
  src/services/api.js   all backend calls (reads VITE_API_URL)
render.yaml     Render blueprint      docker-compose.yml   local development only
```

To change the dummy data, edit `backend/seed/generate_seed_data.py` and run `python seed/generate_seed_data.py`
from `backend/` — it regenerates `01_schema_and_seed_data.sql`.

## Download CSV

The **Download CSV** button saves the rows shown on screen (at most your *Maximum Rows Returned* setting) as
`<question>_<date>.csv`. It is built in the browser — nothing extra is sent to the server. Opens correctly in Excel
(UTF-8 BOM, CRLF), and text starting with `=`, `+`, `-` or `@` is prefixed with `'` so a spreadsheet can't run it as
a formula.
