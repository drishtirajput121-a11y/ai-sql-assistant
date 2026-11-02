"""Sign up / log in / token checks, and that data routes need a login."""

import datetime
import os

os.environ.setdefault("TARGET_DATABASE_URL", "postgresql+psycopg2://u:p@localhost/db")
os.environ.setdefault("OPENROUTER_API_KEY", "test")

import jwt
import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api import routes_auth, routes_settings
from app.auth.deps import get_current_user
from app.config import settings
from app.db import models  # noqa: F401
from app.db.session import Base, get_app_db


@pytest.fixture()
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False)

    def override_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app = FastAPI()
    app.include_router(routes_auth.router)
    app.include_router(routes_settings.router, dependencies=[Depends(get_current_user)])
    app.dependency_overrides[get_app_db] = override_db
    return TestClient(app)


def _signup(c, name="Aanya Sharma", email="Aanya@Test.com", password="secret123"):
    return c.post("/api/auth/signup", json={"name": name, "email": email, "password": password})


def test_signup_returns_token_and_cleans_name_and_email(client):
    r = _signup(client, name="  Aanya   Sharma ")
    assert r.status_code == 201
    assert r.json()["user"]["name"] == "Aanya Sharma"
    assert r.json()["user"]["email"] == "aanya@test.com"
    assert r.json()["access_token"]


def test_duplicate_email_rejected_case_insensitively(client):
    assert _signup(client).status_code == 201
    assert _signup(client, email="AANYA@test.com").status_code == 409


@pytest.mark.parametrize("body", [
    {"name": "x", "email": "a@b.co", "password": "123"},          # too short
    {"name": "x", "email": "nope", "password": "secret123"},      # bad email
    {"name": "   ", "email": "a@b.co", "password": "secret123"},  # blank name
    {"name": "x", "email": "a@b.co", "password": "é" * 40},       # > 72 bytes (bcrypt limit)
])
def test_signup_validation(client, body):
    assert client.post("/api/auth/signup", json=body).status_code == 422


def test_login_and_me(client):
    _signup(client)
    ok = client.post("/api/auth/login", json={"email": "AANYA@test.com", "password": "secret123"})
    assert ok.status_code == 200
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {ok.json()['access_token']}"})
    assert me.json()["name"] == "Aanya Sharma"


def test_wrong_password_and_unknown_email_look_the_same(client):
    _signup(client)
    a = client.post("/api/auth/login", json={"email": "aanya@test.com", "password": "wrongwrong"})
    b = client.post("/api/auth/login", json={"email": "ghost@test.com", "password": "secret123"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()


def test_bad_missing_and_expired_tokens_are_rejected(client):
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer abc.def.ghi"}).status_code == 401
    expired = jwt.encode(
        {"sub": "x", "exp": datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=1)},
        settings.jwt_secret_key, algorithm=settings.jwt_algorithm,
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_protected_routes_need_login_and_settings_are_per_user(client):
    assert client.get("/api/settings").status_code == 401

    t1 = _signup(client).json()["access_token"]
    t2 = _signup(client, name="Rohan", email="r@test.com").json()["access_token"]
    h1, h2 = {"Authorization": f"Bearer {t1}"}, {"Authorization": f"Bearer {t2}"}

    s = client.get("/api/settings", headers=h1).json()
    s["theme"] = "dark"
    assert client.put("/api/settings", json=s, headers=h1).json()["theme"] == "dark"
    assert client.get("/api/settings", headers=h2).json()["theme"] == "light"  # other user unaffected
