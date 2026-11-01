from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db.session import Base, app_engine, ensure_app_schema_is_current
from app.db import models  # noqa: F401 — import so Base knows about the table
from app.api import routes_query, routes_history, routes_schema, routes_explain
from app.api import routes_settings, routes_samples, routes_rate_limit, routes_write

# Create the app's own tables (query history, settings) on startup.
# For anything beyond a college project, use Alembic migrations instead.
ensure_app_schema_is_current()  # add new columns to an existing app_data.db
Base.metadata.create_all(bind=app_engine)

app = FastAPI(title="AI SQL Assistant API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(routes_query.router)
app.include_router(routes_write.router)
app.include_router(routes_history.router)
app.include_router(routes_schema.router)
app.include_router(routes_explain.router)
app.include_router(routes_settings.router)
app.include_router(routes_samples.router)
app.include_router(routes_rate_limit.router)


@app.get("/health")
def health_check():
    return {"status": "ok"}
