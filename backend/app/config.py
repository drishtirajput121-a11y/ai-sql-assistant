"""
All configuration in one place, loaded from environment variables / .env.
Import `settings` anywhere you need config instead of calling os.getenv
directly — keeps every setting discoverable from a single file.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Target database (what users query in natural language)
    target_database_url: str

    # App's own database (query history, sessions)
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

    # RAG / schema retrieval
    schema_retrieval_top_k: int = 5  # hard cap, even if more tables clear the threshold
    schema_retrieval_similarity_threshold: float = 0.35  # tables below this score are dropped
    schema_retrieval_min_floor: float = 0.15  # below THIS, treat it as not a data question at all
    # Small schemas: give the model EVERY table (retrieval only decides which go first), so a
    # retrieval mistake can't hide the right table. Bigger schemas fall back to top-k retrieval.
    schema_full_context_max_tables: int = 15
    # If the SQL references a non-existent column or Postgres rejects it, show the model the
    # error and let it fix the query this many times (0 disables).
    sql_max_repair_attempts: int = 1


    # Auth (JWT). Set JWT_SECRET_KEY in .env to a long random string:
    #   python -c "import secrets; print(secrets.token_urlsafe(48))"
    jwt_secret_key: str = "dev-only-insecure-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7  # 7 days

    # CORS
    frontend_origin: str = "http://localhost:5173"


settings = Settings()
