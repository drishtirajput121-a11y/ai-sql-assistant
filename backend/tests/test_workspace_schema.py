"""
Shared workspace files: ONLY workspace admins can upload; every member (analyst, viewer) can see
the schema of the admin's file, outsiders can't, restrictions are respected, and one person's
upload never deletes another's.

Runs against an isolated in-memory database — nothing here touches your real app database.
"""

import os
from types import SimpleNamespace

os.environ.setdefault("TARGET_DATABASE_URL", "sqlite://")
os.environ.setdefault("OPENROUTER_API_KEY", "test")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api import routes_csv, routes_schema
from app.auth.deps import get_current_user
from app.core import llm_client
from app.db import session as session_mod
from app.db.models import Base, CsvUpload, User, Workspace, WorkspaceMember
from app.db.session import get_app_db
from app.main import app
from app.sql import constraint_judge

CSV_SALES = b"sale_id,item,salary\n1,Widget,100\n2,Gadget,200\n"
CSV_STAFF = b"emp_id,dept\n1,HR\n2,IT\n"


@pytest.fixture
def env(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False)

    for module in (session_mod, routes_csv, routes_schema, constraint_judge):
        monkeypatch.setattr(module, "app_engine", engine)

    def no_ai(*args, **kwargs):  # constraint judge falls back to its deterministic rules
        raise RuntimeError("no LLM in tests")

    monkeypatch.setattr(llm_client, "_ask", no_ai)

    with Session() as s:
        people = {n: User(name=n.title(), email=f"{n}@x.com", password_hash="x")
                  for n in ("owner", "coadmin", "analyst", "viewer", "outsider")}
        s.add_all(people.values())
        s.flush()
        ws = Workspace(name="Team", owner_id=people["owner"].id)
        s.add(ws)
        s.flush()
        for n, role in (("owner", "admin"), ("coadmin", "admin"), ("analyst", "analyst"), ("viewer", "viewer")):
            s.add(WorkspaceMember(workspace_id=ws.id, user_id=people[n].id, role=role))
        s.commit()
        ids = {n: u.id for n, u in people.items()}
        ws_id = ws.id

    def db_override():
        with Session() as s:
            yield s

    app.dependency_overrides[get_app_db] = db_override

    def as_user(name):
        app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=ids[name], name=name.title())
        return TestClient(app)

    def set_restrictions(tables=None, columns=None):
        with Session() as s:
            ws = s.get(Workspace, ws_id)
            ws.restricted_tables, ws.restricted_columns = tables, columns
            s.commit()

    yield SimpleNamespace(as_user=as_user, ws=ws_id, engine=engine, Session=Session, set_restrictions=set_restrictions)
    app.dependency_overrides.clear()


def upload(client, content, filename, workspace_id=None):
    params = {"workspace_id": workspace_id} if workspace_id else {}
    res = client.post("/api/csv/upload", params=params, files={"file": (filename, content, "text/csv")})
    assert res.status_code == 200, res.text
    return res.json()


def schema(client, workspace_id=None):
    params = {"workspace_id": workspace_id} if workspace_id else {}
    res = client.get("/api/schema", params=params)
    assert res.status_code == 200, res.text
    return res.json()


def test_member_sees_the_schema_of_a_file_the_admin_shared(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)

    data = schema(env.as_user("analyst"), env.ws)

    assert data["is_uploaded_file"] is True
    assert data["workspace"]["name"] == "Team" and data["workspace"]["role"] == "analyst"
    table = data["tables"][0]
    assert table["filename"] == "sales.csv"
    assert [c["name"] for c in table["columns"]] == ["sale_id", "item", "salary"]
    assert table["uploaded_by"] == "Owner" and table["is_mine"] is False


def test_viewers_can_see_the_schema_too(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)
    assert len(schema(env.as_user("viewer"), env.ws)["tables"]) == 1


def test_outsiders_cannot_see_a_workspace_schema(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)
    assert env.as_user("outsider").get("/api/schema", params={"workspace_id": env.ws}).status_code == 403


def test_personal_view_does_not_leak_workspace_files(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)
    assert schema(env.as_user("analyst"))["is_uploaded_file"] is False


def test_a_second_admins_upload_does_not_delete_the_first_admins_file(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)
    admin_table = schema(env.as_user("owner"), env.ws)["tables"][0]["name"]

    upload(env.as_user("coadmin"), CSV_STAFF, "staff.csv", env.ws)

    tables = schema(env.as_user("viewer"), env.ws)["tables"]
    assert {t["filename"] for t in tables} == {"sales.csv", "staff.csv"}
    assert inspect(env.engine).has_table(admin_table)


def test_uploading_a_personal_file_keeps_your_workspace_file(env):
    client = env.as_user("owner")
    upload(client, CSV_SALES, "sales.csv", env.ws)
    upload(client, CSV_STAFF, "staff.csv")  # personal upload, no workspace

    assert [t["filename"] for t in schema(client, env.ws)["tables"]] == ["sales.csv"]
    assert schema(client)["filename"] == "staff.csv"


def test_re_uploading_replaces_only_that_admins_own_file(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)
    upload(env.as_user("coadmin"), CSV_STAFF, "staff_v1.csv", env.ws)
    upload(env.as_user("coadmin"), CSV_STAFF, "staff_v2.csv", env.ws)

    names = sorted(t["filename"] for t in schema(env.as_user("owner"), env.ws)["tables"])
    assert names == ["sales.csv", "staff_v2.csv"]


def test_only_admins_can_upload_to_a_workspace(env):
    for who in ("analyst", "viewer", "outsider"):
        res = env.as_user(who).post(
            "/api/csv/upload", params={"workspace_id": env.ws}, files={"file": ("a.csv", CSV_SALES, "text/csv")}
        )
        assert res.status_code == 403, who
    assert schema(env.as_user("owner"), env.ws)["tables"] == []

    upload(env.as_user("coadmin"), CSV_SALES, "ok.csv", env.ws)  # a non-owner admin is fine


def test_everyone_sees_only_the_admins_file_even_if_a_non_admin_has_an_old_one(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)
    # A file left over from before the admin-only rule: uploaded by an analyst.
    with env.Session() as s:
        analyst = s.query(User).filter(User.email == "analyst@x.com").one()
        s.add(CsvUpload(user_id=analyst.id, workspace_id=env.ws, filename="old_analyst.csv",
                        table_name="csv_old", row_count=1, column_info="[]", sensitive_columns="[]"))
        s.commit()

    for who in ("owner", "analyst", "viewer"):
        files = [t["filename"] for t in schema(env.as_user(who), env.ws)["tables"]]
        assert files == ["sales.csv"], who
    res = env.as_user("viewer").get("/api/csv/uploads", params={"workspace_id": env.ws})
    assert [u["filename"] for u in res.json()] == ["sales.csv"]


def test_restrictions_hide_tables_and_columns_from_non_admins_only(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)
    upload(env.as_user("coadmin"), CSV_STAFF, "staff.csv", env.ws)
    env.set_restrictions(tables="staff", columns="Salary")

    analyst_view = schema(env.as_user("analyst"), env.ws)
    assert [t["filename"] for t in analyst_view["tables"]] == ["sales.csv"]
    assert analyst_view["hidden_tables"] == 1
    assert "salary" not in [c["name"] for c in analyst_view["tables"][0]["columns"]]

    admin_view = schema(env.as_user("coadmin"), env.ws)
    assert admin_view["hidden_tables"] == 0
    assert {t["filename"] for t in admin_view["tables"]} == {"staff.csv", "sales.csv"}
    assert "salary" in [c["name"] for c in next(t for t in admin_view["tables"] if t["filename"] == "sales.csv")["columns"]]


def test_sensitive_columns_are_flagged(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)
    columns = schema(env.as_user("analyst"), env.ws)["tables"][0]["columns"]
    assert {c["name"]: c["is_sensitive"] for c in columns} == {"sale_id": False, "item": False, "salary": True}


def test_members_can_list_the_shared_files(env):
    upload(env.as_user("owner"), CSV_SALES, "sales.csv", env.ws)
    res = env.as_user("viewer").get("/api/csv/uploads", params={"workspace_id": env.ws})
    assert res.status_code == 200
    assert [(u["filename"], u["uploaded_by"], u["is_mine"]) for u in res.json()] == [("sales.csv", "Owner", False)]
    assert env.as_user("outsider").get("/api/csv/uploads", params={"workspace_id": env.ws}).status_code == 403
