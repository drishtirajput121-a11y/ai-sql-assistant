"""
All configuration in one place, loaded from environment variables / .env.
Import `settings` anywhere you need config instead of calling os.getenv
directly — keeps every setting discoverable from a single file.
"""

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Target database (what users query in natural language)
    target_database_url: str

    # App's own database (query history, sessions)
    # On Render use a SEPARATE Neon DB (APP_DATABASE_URL=postgresql://...) — SQLite on
    # Render's free tier is wiped on every redeploy since there's no persistent disk.
    app_database_url: str = "sqlite:///./app_data.db"

    # OPTIONAL: a separate DB role that can INSERT/UPDATE/DELETE (never DDL).
    # Leave unset and the assistant stays strictly read-only: if the user asks
    # for a change, they get the warning but "Yes" explains writes are disabled.
    # Create the role with seed/03_write_role.sql.
    write_database_url: str | None = None
    write_confirmation_ttl_seconds: int = 300  # how long a pending "Yes/No" stays valid

    # LLM
    openrouter_api_key: str
    llm_model: str = "openai/gpt-4o-mini"
    # Fail fast instead of hanging: the OpenAI client's defaults are a 10-MINUTE timeout
    # and 2 retries, so one slow provider call could freeze a request for ages.
    llm_timeout_seconds: float = 30.0
    llm_max_retries: int = 1
    # Repeat questions (Run again, sample queries) reuse the SQL that already worked.
    sql_cache_ttl_seconds: int = 900
    sql_cache_max_entries: int = 256

    # Query safety limits
    max_rows_returned: int = 1000
    query_timeout_seconds: int = 10

    # Upload safety
    # 10 MB default; override with MAX_UPLOAD_BYTES env var.
    max_upload_bytes: int = 10 * 1024 * 1024

    # Schema retrieval (typo-tolerant name matching, see app/rag/)
    schema_retrieval_top_k: int = 5  # max tables treated as "most relevant"
    schema_retrieval_min_score: float = 0.35  # name-match score a table needs to count as relevant
    # Small schemas: give the model EVERY table (retrieval only decides which go first), so a
    # retrieval mistake can't hide the right table. Bigger schemas fall back to top-k retrieval.
    schema_full_context_max_tables: int = 15
    # If the SQL references a non-existent column or Postgres rejects it, show the model the
    # error and let it fix the query this many times (0 disables).
    sql_max_repair_attempts: int = 1

    # Auth (JWT). Set JWT_SECRET_KEY in .env to a long random string:
    #   python -c "import secrets; print(secrets.token_urlsafe(48))"
    # WARNING: The default below is intentionally insecure — ONLY for local dev.
    # You MUST override this in production. The server logs a warning on startup
    # if you forget (see app/main.py).
    jwt_secret_key: str = "dev-only-insecure-secret-change-me"
    jwt_algorithm: str = "HS256"
    # 7 days is convenient for demos; reduce to 8h or 1d for production
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days

    # CORS: the frontend's URL. Several origins can be comma-separated,
    # e.g. "https://my-app.vercel.app,http://localhost:5173"
    frontend_origin: str = "http://localhost:5173"

    @field_validator("target_database_url", "app_database_url", "write_database_url", mode="before")
    @classmethod
    def _normalise_postgres_url(cls, value):
        """Neon/Render hand out `postgres://...`; SQLAlchemy needs `postgresql://...`."""
        if isinstance(value, str) and value.startswith("postgres://"):
            return "postgresql://" + value[len("postgres://"):]
        return value

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.frontend_origin.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        """True when JWT_SECRET_KEY has been changed from the insecure dev default."""
        return self.jwt_secret_key != "dev-only-insecure-secret-change-me"


settings = Settings()
