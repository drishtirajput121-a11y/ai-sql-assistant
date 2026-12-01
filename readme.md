<div align="center">

# AI SQL Assistant

**Natural Language → AST-Validated SQL → Interactive Insights & Team Workspaces**

Ask questions or request safe data modifications in plain English. The assistant retrieves relevant schema context, generates dialect-aware SQL, enforces structural AST & role-based security checks, executes safely, masks sensitive columns, and renders interactive charts and downloadable CSV reports.

![React](https://img.shields.io/badge/React-18.2-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=flat-square&logo=fastapi&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?style=flat-square&logo=sqlalchemy&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![sqlglot](https://img.shields.io/badge/SQL_Parser-sqlglot-blueviolet?style=flat-square)

</div>

---

## Table of Contents

- [Why This Project Stands Out](#-why-this-project-stands-out)
- [System Architecture](#-system-architecture)
- [Query & Write-Safety Flowchart](#-query--write-safety-flowchart)
- [Entity-Relationship (ER) Diagram](#-entity-relationship-er-diagram)
- [Workspace RBAC Permission Matrix](#-workspace-rbac-permission-matrix)
- [Project Folder Structure](#-project-folder-structure)
- [API Endpoints Overview](#-api-endpoints-overview)
- [Local Development](#-local-development)
- [Production Deployment (Neon + Render + Vercel)](#-production-deployment-neon--render--vercel)

---

## Why This Project Stands Out

- **Defense-in-Depth SQL Security (`sqlglot` AST Validation)** — Never trusts raw LLM output. Separates read (`validator.py`) and write (`write_validator.py`) validation using structural SQL AST parsing: blocks multi-statement injection, DDL (`DROP`/`ALTER`/`TRUNCATE`), `SELECT ... INTO`, hidden write CTEs, and dangerous database functions, backed by Postgres `SET TRANSACTION READ ONLY` and per-transaction `statement_timeout`.
- **Two-Step Confirmed Writes & Foreign-Key Cascade Planning** — Data modifications (`INSERT` / `UPDATE` / `DELETE`) never auto-execute. They generate a server-side single-use pending token (`pending_writes.py`) with row-impact estimation; if a `DELETE` hits a foreign-key constraint (`23503`), `cascade.py` plans a transactional dependent-row deletion flow for explicit user confirmation.
- **Typo-Tolerant Lexical RAG & Self-Repair Loop** — Matches user questions to schema tables via lexical scoring (`rag/lexical.py`, `rag/retriever.py`) with zero heavy ML runtime dependencies, caches successful SQL per schema/context, and automatically feeds database syntax/column errors back to the LLM for self-repair.
- **Multi-Tenant Workspaces & Enforced RBAC** — Supports **Admin**, **Analyst**, and **Viewer** roles, invite links (copyable or paste-to-join), and table/column-level access restrictions enforced on both read and write validation paths.
- **Batch CSV Ingestion, PK/FK Inference & Data Masking** — Upload up to 5 CSV files simultaneously with automated NULL/duplicate cleaning, deterministic + AI Primary Key & cross-table Foreign Key inference (`constraint_judge.py`), sensitive column masking (`*** hidden ***`), and RFC 4180 CSV export with formula-injection protection.
- **Dynamic Engine Identification & Polished UX** — Automatically detects the connected SQL engine (`PostgreSQL`, `MySQL`, `MariaDB`, `SQLite`, `SQL Server`, etc.), auto-selects visualizations (`Bar`, `Line`, `Table`) via Recharts, supports Light/Dark theming via CSS variables, and enforces a desktop/laptop experience guard.

---

## System Architecture

```mermaid
flowchart LR
    U["User Browser (Desktop / Laptop)"] --> FE["Frontend (React + Vite + Tailwind + Recharts on Vercel)"]
    FE -->|HTTPS + JWT Bearer| API["Backend API (FastAPI + SQLAlchemy + sqlglot on Render)"]
    API -->|OpenAI SDK| LLM["OpenRouter LLM (SQL, Explain, Optimize, Constraint Inference)"]
    API -->|Read-Only Role| TDB[("Target Database: PostgreSQL / MySQL / SQLite")]
    API -->|Read-Write Role - Confirmed Writes Only| TDB
    API -->|Users, Workspaces, History, CSV Tables| ADB[("App Database on Neon PostgreSQL / SQLite")]
```

---

## Query & Write-Safety Flowchart

```mermaid
flowchart TD
    A["User Submits Natural Language Prompt"] --> B["JWT Auth, Daily Rate Limit & Workspace Role Check"]
    B --> C["Lexical RAG Retrieval + Scoped Schema Context"]
    C --> D["LLM SQL Generation (with Cache Lookup)"]
    D --> E{"Ambiguous Question?"}
    E -->|Yes| E1["Return Helpful Clarification Prompt"]
    E -->|No| F{"classify_sql: Read or Write?"}

    F -->|Read: SELECT / UNION| G["AST Read Validator + Table/Column Restrictions"]
    G -->|Fixable Error| G1["LLM Self-Repair Loop"]
    G1 --> G
    G -->|Safety Block| G2["Log Blocked Query & Return Error"]
    G -->|Valid| H["Execute on Read-Only Transaction + Row Cap + Timeout"]
    H --> I["Mask Sensitive CSV Columns + Select Chart Type"]
    I --> J["Save QueryHistory & Return Table / Chart / CSV Export"]

    F -->|Write: INSERT / UPDATE / DELETE| K{"Role == Viewer?"}
    K -->|Yes| K1["Block Modification & Log Attempt"]
    K -->|No: Admin or Analyst| L["AST Write Validator + Restriction Checks"]
    L -->|Invalid| L1["Log Blocked Write & Return Reason"]
    L -->|Valid| M["Store One-Time Token & Return WriteConfirmation Card"]
    M -->|User Clicks Yes| N["Re-Verify Role, Scope & Restrictions -> Execute in Transaction"]
    N -->|FK Violation 23503| N1["Cascade Planner Offers Dependent Delete Confirmation"]
    N -->|Success| O["Return Affected Count + Masked Post-Write Table Preview + CSV Download"]
```

---

## Entity-Relationship (ER) Diagram

Schema defined in [`backend/app/db/models.py`](backend/app/db/models.py) for authentication, workspace collaboration, CSV metadata, query auditing, and user preferences:

```mermaid
erDiagram
    USERS {
        string id PK
        string name
        string email UK
        string password_hash
        datetime created_at
    }

    USER_SETTINGS {
        string user_id PK
        string theme
        int max_rows
        string default_chart_type
        boolean show_sql_by_default
        boolean show_explanation_by_default
        string database_display_name
    }

    WORKSPACES {
        string id PK
        string name
        text description
        string owner_id FK
        text restricted_tables
        text restricted_columns
        datetime created_at
    }

    WORKSPACE_MEMBERS {
        string id PK
        string workspace_id FK
        string user_id FK
        string role
        string invited_by
        datetime joined_at
    }

    WORKSPACE_INVITES {
        string id PK
        string workspace_id FK
        string token UK
        string email
        string role
        datetime expires_at
        boolean used
        string created_by FK
        datetime created_at
    }

    CSV_UPLOADS {
        string id PK
        string user_id FK
        string workspace_id FK
        string filename
        string table_name
        int row_count
        text column_info
        text sensitive_columns
        datetime created_at
    }

    QUERY_HISTORY {
        string id PK
        string session_id
        string workspace_id FK
        text question
        text generated_sql
        text explanation
        boolean is_blocked
        text block_reason
        string chart_type
        int rows_returned
        float execution_time_ms
        text tables_used
        boolean is_deleted
        datetime created_at
    }

    USERS ||--o| USER_SETTINGS : "has preferences"
    USERS ||--o{ WORKSPACES : "owns"
    USERS ||--o{ WORKSPACE_MEMBERS : "joins as member"
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : "has members"
    WORKSPACES ||--o{ WORKSPACE_INVITES : "generates invites"
    USERS ||--o{ WORKSPACE_INVITES : "creates"
    USERS ||--o{ CSV_UPLOADS : "uploads"
    WORKSPACES ||--o{ CSV_UPLOADS : "hosts shared files"
    WORKSPACES ||--o{ QUERY_HISTORY : "scopes audit log"
```

---

## Workspace RBAC Permission Matrix

| Capability | Admin / Owner | Analyst | Viewer |
| :--- | :---: | :---: | :---: |
| Run read-only queries (`SELECT`) & view data | ✅ | ✅ | ✅ |
| Export results to CSV (with sensitive masking) | ✅ | ✅ | ✅ |
| Run data modifications (`INSERT` / `UPDATE` / `DELETE`) | ✅ | ✅ | ❌ |
| Subject to restricted tables & columns | ❌ *(unrestricted)* | ✅ | ✅ |
| Upload, delete, or mask CSV files | ✅ | ❌ | ❌ |
| Invite members, change roles, & configure restrictions | ✅ | ❌ | ❌ |
| Delete workspace | ✅ *(owner)* | ❌ | ❌ |

---

## Project Folder Structure

```text
ai-sql-assistant/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── routes_auth.py         # Signup, login, JWT session user
│   │   │   ├── routes_csv.py          # Batch CSV upload (up to 5), cleaning, masking
│   │   │   ├── routes_explain.py      # AI plain-English explanation & query optimizer
│   │   │   ├── routes_history.py      # Soft-deleted query history, search & stats
│   │   │   ├── routes_query.py        # Main NL -> SQL pipeline & write proposal
│   │   │   ├── routes_rate_limit.py   # Daily query quota enforcement (100/day)
│   │   │   ├── routes_samples.py      # Curated sample natural-language prompts
│   │   │   ├── routes_schema.py       # Live DB & CSV schema + FK cross-linking
│   │   │   ├── routes_settings.py     # User preferences & auto-detected DB dialect
│   │   │   ├── routes_workspace.py    # Workspaces, RBAC, members, invites & history
│   │   │   └── routes_write.py        # One-time token confirmation & cascade execution
│   │   ├── auth/                      # Password hashing (bcrypt) & JWT dependencies
│   │   ├── context/                   # Per-session conversational follow-up memory
│   │   ├── core/                      # OpenRouter client, prompt templates & SQL cache
│   │   ├── db/                        # SQLAlchemy models, engines & dialect detection
│   │   ├── rag/                       # Lexical typo-tolerant table matching & retrieval
│   │   ├── schemas/                   # Pydantic request/response contracts
│   │   ├── sql/                       # AST validators, executor, FK cascade & constraint judge
│   │   ├── viz/                       # Automatic Bar / Line / Table chart selector
│   │   ├── config.py                  # Pydantic Settings configuration
│   │   └── main.py                    # FastAPI app, security headers, CORS & /health
│   ├── seed/                          # SQL schema, seed data, read-only & write roles
│   ├── tests/                         # RBAC, schema, validator, cascade & perf tests
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Auth/                  # Auth layout shell
│   │   │   ├── Chat/                  # ChatInput, SQLBlock, ResultsTable, ResultsChart, WriteConfirmCard
│   │   │   ├── Csv/                   # Multi-file CsvUploadModal with live masking preview
│   │   │   ├── RightPanel/            # Resizable details, explanation, schema & history cards
│   │   │   ├── Sidebar/               # Navigation, quick actions & footer
│   │   │   ├── Topbar/                # Dynamic DB engine badge, theme toggle & account menu
│   │   │   ├── Workspace/             # CreateWorkspaceModal, JoinByLinkModal, ShareWorkspaceModal, MemberList
│   │   │   ├── LimitReachedModal.jsx
│   │   │   └── MobileUnsupportedScreen.jsx
│   │   ├── context/                   # AuthContext & SettingsContext (light/dark theme)
│   │   ├── pages/                     # Home, NewQuery, DatabaseSchema, Workspaces, History, Settings, Auth
│   │   ├── services/api.js            # Typed API client with JWT & workspace scoping
│   │   ├── utils/csv.js               # RFC 4180 CSV builder with formula-injection protection
│   │   ├── App.jsx                    # Router, mobile guard & workspace state
│   │   └── index.css                  # Light/Dark CSS variable theme definitions
│   └── package.json
├── docker-compose.yml                 # Local Postgres 16 + FastAPI dev stack
├── render.yaml                        # Render Blueprint configuration
└── readme.md
```

---

## API Endpoints Overview

| Group | Endpoints | Purpose |
| :--- | :--- | :--- |
| **Auth** | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me` | Account registration, bcrypt verification & JWT issuance |
| **Query & Write** | `POST /api/query`, `POST /api/query/confirm` | NL → SQL execution, RBAC checks, & confirmed writes with cascade |
| **Explain & Optimize** | `POST /api/explain`, `POST /api/explain-simple`, `POST /api/optimize` | Plain-English query breakdown & index/SQL tuning tips |
| **CSV Data** | `POST /api/csv/upload`, `GET /api/csv/uploads`, `PUT /api/csv/uploads/{id}/sensitive`, `DELETE /api/csv/uploads/{id}` | Batch upload (up to 5 files), NULL/duplicate cleaning & column masking |
| **Schema** | `GET /api/schema`, `POST /api/schema/refresh` | Scoped table/column introspection & cross-table FK links |
| **Workspaces** | `GET/POST /api/workspaces`, `PUT/DELETE /api/workspaces/{id}`, `POST /invite`, `GET/POST /join/{token}`, `PUT/DELETE /members/{uid}` | Multi-tenant teams, RBAC roles, invite links & table/column restrictions |
| **History & Settings** | `GET/DELETE /api/history`, `GET /api/rate-limit`, `GET/PUT /api/settings`, `GET /api/samples`, `GET /health` | Audit logs, daily quota, preferences & dynamic DB health check |

---

## Local Development

### Option 1: Docker Compose (Postgres + Backend)

```bash
cp backend/.env.example backend/.env      # Set OPENROUTER_API_KEY and JWT_SECRET_KEY
docker compose up --build                 # FastAPI running at http://localhost:8000 (/docs)

cd frontend
npm install && npm run dev                # React UI running at http://localhost:5173
```

### Option 2: Manual Setup

1. **Backend (`backend/`)**
   ```bash
   cd backend
   python -m venv venv
   # Windows: venv\Scripts\activate   |   macOS/Linux: source venv/bin/activate
   pip install -r requirements.txt
   cp .env.example .env                   # Configure TARGET_DATABASE_URL, OPENROUTER_API_KEY, JWT_SECRET_KEY
   uvicorn app.main:app --reload
   ```
2. **Frontend (`frontend/`)**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
3. **Optional Seed Data**: Execute `backend/seed/01_schema_and_seed_data.sql`, `02_readonly_role.sql`, and optionally `03_write_role.sql` on your target PostgreSQL database.

---

## Production Deployment (Neon + Render + Vercel)

Deploy in order: **Neon → Render → Vercel → CORS Origin**.

### 1. Neon (PostgreSQL)
1. Create a Neon project and create two databases:
   - `app_db` — stores users, workspaces, query history, settings, and uploaded CSV tables (`APP_DATABASE_URL`).
   - `sample_db` *(optional if using only CSV uploads)* — demo e-commerce tables (`TARGET_DATABASE_URL`, optionally `WRITE_DATABASE_URL`).
2. If seeding `sample_db`, run `01_schema_and_seed_data.sql`, `02_readonly_role.sql`, and optionally `03_write_role.sql` in the Neon SQL Editor (updating passwords first).

### 2. Render (Backend)
1. Connect this repository in Render via **New → Blueprint** (`render.yaml`) or create a Web Service with Root Directory `backend`, Build Command `pip install -r requirements.txt`, Start Command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, and `PYTHON_VERSION=3.11.9`.
2. Set environment variables:
   - `APP_DATABASE_URL` — Neon owner connection string (`?sslmode=require`)
   - `TARGET_DATABASE_URL` — Neon read-only connection string (`?sslmode=require`)
   - `WRITE_DATABASE_URL` *(optional)* — Neon writer connection string
   - `OPENROUTER_API_KEY` — OpenRouter API key
   - `JWT_SECRET_KEY` — random secret (`python -c "import secrets; print(secrets.token_urlsafe(48))"`)
   - `FRONTEND_ORIGIN` — your Vercel URL (no trailing slash)

### 3. Vercel (Frontend)
1. Import the repository in Vercel with **Root Directory** set to `frontend` (Vite preset).
2. Add environment variable `VITE_API_URL` = `https://<your-render-service>.onrender.com` (no trailing slash).
3. Deploy, then verify `FRONTEND_ORIGIN` in Render matches your live Vercel domain.
