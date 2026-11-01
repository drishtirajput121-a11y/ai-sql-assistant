# 🤖 AI SQL Assistant

An enterprise-ready, natural language to SQL assistant combining **Retrieval-Augmented Generation (RAG)** for intelligent schema pruning, **deterministic AST-based security validation**, **read-only database sandboxing**, and **automated chart visualization**.

Built with a **FastAPI** backend and a **React + Tailwind CSS** frontend.

---

## 📑 Table of Contents

- [Overview & Architecture](#-overview--architecture)
- [Key Features](#-key-features)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Prerequisites](#-prerequisites)
- [Quick Start: Docker (Recommended)](#-quick-start-docker-recommended)
- [Manual Setup (Local Development)](#-manual-setup-local-development)
  - [1. Database Setup (PostgreSQL)](#1-database-setup-postgresql)
  - [2. Backend Setup (FastAPI)](#2-backend-setup-fastapi)
  - [3. Frontend Setup (React + Vite)](#3-frontend-setup-react--vite)
- [Configuration & Environment Variables](#-configuration--environment-variables)
- [Demo Database & Example Questions](#-demo-database--example-questions)
- [API Endpoints](#-api-endpoints)
- [Security Model](#-security-model)
- [Troubleshooting](#-troubleshooting)

---

## 🔭 Overview & Architecture

When a user asks a question like *"Show me the top 5 customers by total order amount and plot it as a bar chart"*, the request passes through a multi-stage, secure pipeline:

```
┌────────────────────────────────────────────────────────────────────────┐
│                              React Frontend                            │
│                     (Vite + Tailwind CSS + Recharts)                   │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ POST /api/query
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                           FastAPI Backend                              │
│                                                                        │
│ 1. Conversational Memory ─── Pulls recent turns for multi-turn context │
│ 2. Schema RAG Retriever  ─── all-MiniLM-L6-v2 embeds prompt & selects  │
│                              top-k relevant tables (avoids prompt bloat)│
│ 3. SQL Generator         ─── LLM (OpenRouter / gpt-4o-mini) crafts SQL │
│ 4. AST Validator         ─── sqlglot verifies query is strictly a safe │
│                              read-only SELECT on whitelisted tables    │
│ 5. Sandboxed Execution   ─── PostgreSQL read-only role with timeout &  │
│                              row limit enforcement                     │
│ 6. Chart & Metric Engine ─── Selects bar / line / table based on types │
│ 7. Query Explainer       ─── Generates plain English explanations      │
│ 8. Audit Store           ─── Logs executions to local SQLite database  │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                         ┌──────────┴──────────┐
                         ▼                     ▼
                ┌────────────────┐    ┌─────────────────┐
                │ Target DB      │    │ App Database    │
                │ (PostgreSQL    │    │ (SQLite         │
                │  Read-Only)    │    │  app_data.db)   │
                └────────────────┘    └─────────────────┘
```

---

## ✨ Key Features

- **Natural Language to SQL**: Converts ambiguous human questions into clean, standards-compliant SQL queries.
- **RAG-based Schema Pruning**: Uses a local `sentence-transformers` model (`all-MiniLM-L6-v2`) to compare user intents against cached table embeddings, retrieving only the most relevant tables.
- **Multi-layered Deterministic Security**:
  - **Zero LLM-reliance for safety**: Security decisions are deterministic and never delegated to an AI model.
  - **AST Validation**: Uses `sqlglot` to parse the abstract syntax tree, enforcing single-statement `SELECT` operations and rejecting DDL/DML (`DROP`, `INSERT`, `UPDATE`, `ALTER`, etc.).
  - **Database Role Sandboxing**: Queries run through a dedicated PostgreSQL `readonly_user` role with `SET TRANSACTION READ ONLY`.
  - **Resource Guards**: Configurable statement timeouts (`10s`) and hard row limits (`MAX_ROWS_RETURNED = 1000`).
- **Automatic Chart Selection**: Intelligently recommends and formats visualization types (Bar chart, Line chart, or Table) using column data types and cardinality.
- **Multi-turn Conversational Memory**: Supports iterative questions (e.g., *"Filter that by last month"* or *"Now only show electronics"*).
- **One-Click Query Tuning & Explanations**: Includes endpoints for query optimization advice, index suggestions, and beginner-friendly query breakdowns.
- **Separate Audit Database**: App bookkeeping (sessions, query history, settings) is stored in a separate SQLite database (`app_data.db`), ensuring zero risk to client data.

---

## 🛠️ Tech Stack

### Backend
- **Framework**: [FastAPI](https://fastapi.tiangolo.com/) (Python 3.10+)
- **Server**: [Uvicorn](https://www.uvicorn.org/)
- **LLM Provider**: [OpenRouter API](https://openrouter.ai/) (Default: `openai/gpt-4o-mini`)
- **Embeddings**: `sentence-transformers` (`all-MiniLM-L6-v2` - free, runs locally)
- **SQL Parsing & AST**: [sqlglot](https://github.com/tobymao/sqlglot)
- **ORM & DB Drivers**: [SQLAlchemy 2.0](https://www.sqlalchemy.org/), `psycopg2-binary`, SQLite

### Frontend
- **Framework**: [React 18](https://react.dev/) + [Vite](https://vitejs.dev/)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/)
- **Visualizations**: [Recharts](https://recharts.org/)
- **Icons**: [Lucide React](https://lucide.dev/)

### Infrastructure & Database
- **Containerization**: Docker & Docker Compose
- **Target Database**: PostgreSQL 16
- **App Storage**: SQLite 3

---

## 📁 Project Structure

```text
ai-sql-assistant/
├── docker-compose.yml           # Root Docker Compose for full-stack startup
├── backend/
│   ├── Dockerfile               # Backend container definition
│   ├── docker-compose.yml       # Backend + Postgres compose configuration
│   ├── requirements.txt         # Python dependencies
│   ├── .env.example             # Template for backend environment variables
│   ├── seed/
│   │   ├── 01_schema_and_seed_data.sql   # 12-table demo e-commerce schema
│   │   └── 02_readonly_role.sql          # Creates readonly_user with SELECT only
│   └── app/
│       ├── main.py              # FastAPI app instance, CORS & route registration
│       ├── config.py            # Centralized settings via pydantic-settings
│       ├── api/                 # REST route handlers (query, schema, history, etc.)
│       ├── core/                # LLM client & prompt templates
│       ├── context/             # Multi-turn conversational memory
│       ├── db/                  # Database connections & SQLAlchemy models
│       ├── rag/                 # Local embeddings & cosine similarity retriever
│       ├── schemas/             # Pydantic request/response schemas
│       ├── sql/                 # Generator, validator, introspector, executor
│       └── viz/                 # Automatic chart selector
├── frontend/
│   ├── package.json             # Frontend dependencies & scripts
│   ├── vite.config.js           # Vite dev server configuration
│   ├── tailwind.config.js       # Tailwind CSS design system tokens
│   └── src/
│       ├── App.jsx              # Main dashboard layout & state management
│       ├── main.jsx             # React application entry point
│       ├── components/
│       │   ├── Chat/            # Messages, SQL code block, chart/table cards
│       │   ├── Sidebar/         # Navigation, quick action pills
│       │   ├── Topbar/          # Header, database status
│       │   └── RightPanel/      # Schema browser, history, query inspector
│       └── data/                # Sample questions & mock definitions
└── README.md
```

---

## 📋 Prerequisites

Before running the application, ensure you have the following installed:

1. **Docker & Docker Compose** (Recommended): [Install Docker Desktop](https://www.docker.com/products/docker-desktop/)  
   *OR*
2. **Manual Development Tools**:
   - **Python**: version 3.10 or 3.11 ([Download Python](https://www.python.org/))
   - **Node.js**: version 18+ and npm ([Download Node.js](https://nodejs.org/))
   - **PostgreSQL**: version 15+ ([Download PostgreSQL](https://www.postgresql.org/))
3. **OpenRouter API Key**:
   - Obtain an API key from [OpenRouter](https://openrouter.ai/keys) (free/pay-as-you-go).

---

## 🚀 Quick Start: Docker (Recommended)

Running with Docker Compose starts both **PostgreSQL** (pre-seeded with the 12-table e-commerce dataset) and the **FastAPI Backend**.

### 1. Clone the repository
```bash
git clone https://github.com/drishtirajput121-a11y/ai-sql-assistant.git
cd ai-sql-assistant
```

### 2. Configure environment variables
Copy the sample environment file and insert your OpenRouter API key:
```bash
# On Linux/macOS
cp backend/.env.example backend/.env

# On Windows (PowerShell)
Copy-Item backend\.env.example backend\.env
```

Open `backend/.env` in any editor and set:
```env
OPENROUTER_API_KEY=your_actual_openrouter_api_key_here
```

### 3. Start PostgreSQL and the Backend
From the root directory:
```bash
docker compose up --build
```
> The PostgreSQL container automatically seeds the database using the SQL scripts in `backend/seed/` on the initial run.
> 
> - **API URL**: `http://localhost:8000`
> - **Interactive Swagger Docs**: `http://localhost:8000/docs`

### 4. Start the Frontend
Open a new terminal window:
```bash
cd frontend
npm install
npm run dev
```

Visit **`http://localhost:5173`** in your browser!

---

## 💻 Manual Setup (Local Development)

If you prefer to run services natively without Docker, follow the steps below.

### 1. Database Setup (PostgreSQL)

1. Make sure your local PostgreSQL service is running.
2. Create the sample database:
   ```bash
   createdb -U postgres sample_db
   ```
3. Execute the seed scripts in order:
   ```bash
   # Load the 12-table demo schema and seed records:
   psql -U postgres -d sample_db -f backend/seed/01_schema_and_seed_data.sql

   # Create the read-only sandbox role:
   psql -U postgres -d sample_db -f backend/seed/02_readonly_role.sql
   ```

### 2. Backend Setup (FastAPI)

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Create and activate a Python virtual environment:
   ```bash
   # Windows (PowerShell)
   python -m venv venv
   .\venv\Scripts\Activate.ps1

   # Linux/macOS
   python3 -m venv venv
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install --upgrade pip
   pip install -r requirements.txt
   ```
   *(Note: On first run, `sentence-transformers` downloads the lightweight `all-MiniLM-L6-v2` model weights locally).*
4. Create `.env` from template:
   ```bash
   cp .env.example .env
   ```
5. Update your `backend/.env` file:
   ```env
   TARGET_DATABASE_URL=postgresql://readonly_user:readonly_password@localhost:5432/sample_db
   APP_DATABASE_URL=sqlite:///./app_data.db
   OPENROUTER_API_KEY=your_openrouter_api_key
   LLM_MODEL=openai/gpt-4o-mini
   FRONTEND_ORIGIN=http://localhost:5173
   ```
6. Start the development server:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
   Check `http://localhost:8000/health` to confirm the backend is up.

### 3. Frontend Setup (React + Vite)

The frontend is built using **React 18** powered by **Vite** as the next-generation frontend build tool and dev server (replacing legacy Create React App for ultra-fast Hot Module Replacement (HMR) and optimized esbuild bundling).

#### A. Running the Existing Vite App
1. Open a terminal and navigate to the `frontend/` folder:
   ```bash
   cd frontend
   ```

2. Verify your Node.js and npm versions:
   ```bash
   node -v   # Should be v18.0.0 or higher
   npm -v    # Should be v9.0.0 or higher
   ```

3. Install project dependencies:
   ```bash
   npm install
   ```
   This installs React, Vite, Lucide icons, Recharts, and Tailwind CSS.

4. Start the Vite local development server:
   ```bash
   npm run dev
   ```
   Vite starts the server almost instantly:
   ```text
     VITE v5.2.0  ready in 240 ms

     ➜  Local:   http://localhost:5173/
     ➜  Network: use --host to expose
     ➜  press h + enter to show help
   ```

5. Open your browser and go to **`http://localhost:5173`**.

---

#### B. Available Vite Scripts
Inside `frontend/package.json`:
- `npm run dev`: Starts Vite local development server with instant Hot Module Replacement (HMR).
- `npm run build`: Compiles and bundles production-ready HTML, CSS, and JS files into the `frontend/dist/` directory using Rollup.
- `npm run preview`: Locally serves the production build from `dist/` on `http://localhost:4173` for testing before deployment.

---

#### C. How This Vite + React Project Was Configured (Reference)
If you ever want to replicate or initialize a similar Vite + React app from scratch, here is how it is set up:

1. **Scaffold Vite with React**:
   ```bash
   npm create vite@latest frontend -- --template react
   cd frontend
   ```

2. **Install Styling & UI Libraries**:
   ```bash
   npm install lucide-react recharts react-router-dom
   npm install -D tailwindcss postcss autoprefixer
   npx tailwindcss init -p
   ```

3. **Configure Vite (`vite.config.js`)**:
   ```javascript
   import { defineConfig } from "vite";
   import react from "@vitejs/plugin-react";

   export default defineConfig({
     plugins: [react()],
     server: {
       port: 5173, // Fixed dev port matching backend CORS
       open: true, // Automatically open browser on start
     },
   });
   ```

4. **Connect to Backend API**:
   The frontend communicates with the FastAPI server via `http://localhost:8000` (defined in `src/App.jsx` as `API_BASE`). Ensure your backend is running before firing queries.

---

## ⚙️ Configuration & Environment Variables

All backend settings are loaded from `backend/.env`:

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `TARGET_DATABASE_URL` | *Required* | Connection string to the target database (must use `readonly_user`). |
| `APP_DATABASE_URL` | `sqlite:///./app_data.db` | Storage connection for query audit history and user preferences. |
| `OPENROUTER_API_KEY` | *Required* | API key for LLM queries via OpenRouter. |
| `LLM_MODEL` | `openai/gpt-4o-mini` | LLM model identifier (supports Anthropic, OpenAI, Meta, etc.). |
| `MAX_ROWS_RETURNED` | `1000` | Safety threshold for the maximum number of rows returned. |
| `QUERY_TIMEOUT_SECONDS`| `10` | SQL statement timeout limit in seconds. |
| `SCHEMA_RETRIEVAL_TOP_K` | `5` | Maximum number of tables to include in LLM context per query. |
| `SCHEMA_RETRIEVAL_SIMILARITY_THRESHOLD` | `0.35` | Minimum cosine similarity score for relevant schema retrieval. |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | Allowed CORS origin for frontend requests. |

---

## 🛒 Demo Database & Example Questions

The demo schema contains 12 normalized e-commerce tables:
- `customers` & `shipping_addresses`
- `orders`, `order_items`, & `payments`
- `products`, `categories`, & `coupons`
- `suppliers`, `warehouses`, `employees`, & `reviews`

### Example queries you can try in the chat:
1. **Aggregations & Charts**:
   > *"Show me the top 5 customers by total order amount and plot it as a bar chart."*
2. **Category Insights**:
   > *"What are total sales broken down by product category?"*
3. **Time-series Trend**:
   > *"Show monthly revenue trends for the past year as a line chart."*
4. **Multi-table Joins**:
   > *"List all customers with their most recent order date and payment method."*
5. **Conversational Follow-ups**:
   > First prompt: *"Show me the top 5 products by price."*  
   > Follow-up: *"Which of these have stock less than 20?"*

---

## 📡 API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/query` | Generates SQL, validates AST, executes read-only, and returns chart/table. |
| `GET` | `/api/history` | Lists a session's queries. Supports `q` (search), `status` (`all`/`success`/`blocked`), `limit`, `offset`; returns `total` for pagination. |
| `GET` | `/api/history/stats` | Totals for the History page header (total / successful / blocked / avg execution ms). |
| `GET` | `/api/history/{id}` | One history entry (pass `session_id` to scope it to its owner). |
| `DELETE` | `/api/history/{id}` | Soft-deletes one entry (`session_id` required). Doesn't refund the daily rate limit. |
| `DELETE` | `/api/history` | Soft-deletes every entry for a `session_id`. |
| `GET` | `/api/schema` | Introspects tables, columns, and foreign keys. |
| `POST` | `/api/schema/refresh` | Re-reads target DB schema and updates RAG embeddings. |
| `POST` | `/api/optimize` | Provides database index tips and performance recommendations. |
| `POST` | `/api/explain-simple` | Explains SQL logic in beginner-friendly language. |
| `POST` | `/api/query/confirm` | Answers a "this will change your data — continue?" prompt. `confirm: true` runs the server-stored statement on the write role; `false` cancels. |
| `GET` | `/api/samples` | Lists curated sample queries. |
| `GET` | `/api/rate-limit` | Checks daily quota usage and reset countdown. |
| `GET` | `/health` | Liveness check endpoint. |

Interactive API documentation and schema specifications are accessible at **`http://localhost:8000/docs`**.

---

## 🔒 Security Model

1. **Deterministic AST Filtering**:
   Before reaching the database, all generated SQL strings are parsed into an Abstract Syntax Tree via `sqlglot`. Only single-expression `SELECT` queries referencing whitelisted tables are permitted.
2. **PostgreSQL Role Sandbox**:
   The database credentials supplied in `TARGET_DATABASE_URL` belong to a strictly limited role:
   ```sql
   CREATE ROLE readonly_user WITH LOGIN PASSWORD 'readonly_password';
   GRANT CONNECT ON DATABASE sample_db TO readonly_user;
   GRANT USAGE ON SCHEMA public TO readonly_user;
   GRANT SELECT ON ALL TABLES IN SCHEMA public TO readonly_user;
   ```
3. **Execution Guards**:
   Each query execution enforces a transaction-level read-only mode (`SET TRANSACTION READ ONLY`), a strict statement execution timeout, and an explicit `LIMIT` clause.

---

## ❓ Troubleshooting

<details>
<summary><b>1. Error: <code>password authentication failed for user "readonly_user"</code></b></summary>

Make sure `backend/seed/02_readonly_role.sql` was executed on your PostgreSQL instance, or verify that the credentials in `backend/.env` match the password set in your database.
</details>

<details>
<summary><b>2. ModuleNotFoundError: No module named 'sentence_transformers'</b></summary>

Ensure your Python virtual environment is activated before launching Uvicorn (`.\venv\Scripts\Activate.ps1` on Windows or `source venv/bin/activate` on macOS/Linux), then run `pip install -r requirements.txt`.
</details>

<details>
<summary><b>3. CORS error when fetching from frontend</b></summary>

Check that `FRONTEND_ORIGIN` in `backend/.env` matches the exact URL of your Vite development server (default is `http://localhost:5173`).
</details>

<details>
<summary><b>4. Rate limit or quota errors with OpenRouter</b></summary>

Ensure `OPENROUTER_API_KEY` is populated in `backend/.env` with an active key that has available credits. You can test your key at [OpenRouter](https://openrouter.ai/).
</details>

---

## 👥 Authors & Acknowledgments

- **Drishti Rajput** — *AI SQL Assistant Project*
- Built with [FastAPI](https://fastapi.tiangolo.com/), [React](https://react.dev/), [Vite](https://vitejs.dev/), and [Tailwind CSS](https://tailwindcss.com/).

---

## ⚠️ Data-changing requests (optional write path)

Normal questions are still **SELECT-only** and run as `readonly_user`. If the user explicitly asks to change data
("delete all records", "update the price of…"), the assistant **does not run anything**. It shows the generated SQL,
the tables, an estimate of how many rows are affected, and a **No / Yes** choice.

- **Off by default.** Writes only work if `WRITE_DATABASE_URL` points at a separate role created by
  `backend/seed/03_write_role.sql` (row changes only — no DDL). Without it, "Yes" explains that writes are disabled.
- **Server-side approval.** "Yes" sends only a one-time token (expires after 5 min, tied to the session). The server runs the statement
  it stored, re-validated — never SQL from the browser.
- **Still blocked entirely:** `DROP`, `ALTER`, `CREATE`, `TRUNCATE`, multiple statements, unknown tables/columns.
- **All-or-nothing:** the statement runs in one transaction; a foreign-key error etc. leaves your data untouched.
- Run the checks: `cd backend && pip install pytest && pytest tests/ -q`
