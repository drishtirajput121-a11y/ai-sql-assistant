import logging
import threading
import time
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db.session import Base, app_engine, detect_database_name, ensure_app_schema_is_current
from app.db import models  # noqa: F401 — import so Base knows about the table
from app.api import routes_query, routes_history, routes_schema, routes_explain
from app.api import routes_settings, routes_samples, routes_rate_limit, routes_write, routes_auth, routes_csv, routes_workspace
from app.auth.deps import get_current_user

# Create the app's own tables on startup using SQLAlchemy models first,
# then run column-level migrations for existing databases.
Base.metadata.create_all(bind=app_engine)
ensure_app_schema_is_current()

log = logging.getLogger("uvicorn.error")


def _warm_up() -> None:
    """Runs in the background at startup, so the server is reachable immediately but the
    first question doesn't also have to read the database schema."""
    start = time.perf_counter()
    try:
        from app.rag import retriever

        retriever.warm_up()
        log.info("Warm-up finished in %.1fs.", time.perf_counter() - start)
    except Exception as exc:  # DB unreachable... the first request will surface it
        log.warning("Warm-up skipped (%s). The first question will do this work instead.", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    threading.Thread(target=_warm_up, name="warm-up", daemon=True).start()
    yield


app = FastAPI(title="AI SQL Assistant API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next) -> Response:
    """Attach security headers to every response.

    These protect against common browser-based attacks:
    - X-Content-Type-Options: stops the browser sniffing a different MIME type
    - X-Frame-Options: prevents clickjacking via <iframe>
    - X-XSS-Protection: legacy XSS filter (belt-and-suspenders)
    - Referrer-Policy: limits the Referer header to the same origin
    - Permissions-Policy: disables browser features the API never uses
    """
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    return response


# Public: sign up / log in. Everything else needs a valid login token (JWT).
app.include_router(routes_auth.router)
app.include_router(routes_workspace.router)

_protected = [Depends(get_current_user)]
for _router in (
    routes_query.router,
    routes_write.router,
    routes_history.router,
    routes_schema.router,
    routes_explain.router,
    routes_settings.router,
    routes_samples.router,
    routes_rate_limit.router,
    routes_csv.router,
):
    app.include_router(_router, dependencies=_protected)

if settings.jwt_secret_key == "dev-only-insecure-secret-change-me":
    log.warning(
        "JWT_SECRET_KEY is not set — using an insecure development secret. "
        "Set it in .env before deploying."
    )


@app.get("/health")
def health_check():
    return {"status": "ok", "database": detect_database_name()}
