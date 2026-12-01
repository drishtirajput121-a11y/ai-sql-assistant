"""
Workspace Role-Based Access Control (RBAC) tests:
  - Admin:   full access (read + modify data, upload/manage CSVs, manage workspace, bypass restrictions)
  - Analyst: can read (SELECT) and modify data (INSERT/UPDATE/DELETE) on non-restricted tables/columns;
             cannot perform admin-only workspace/file management
  - Viewer:  read-only (can execute SELECT queries to view data; strictly blocked from proposing
             or confirming ANY data modification or performing admin actions)
"""

import os
from types import SimpleNamespace

os.environ.setdefault("TARGET_DATABASE_URL", "sqlite://")
os.environ.setdefault("OPENROUTER_API_KEY", "test")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api import routes_csv, routes_query, routes_schema, routes_write
from app.auth.deps import get_current_user
from app.core import llm_client
from app.db import session as session_mod
from app.db.models import Base, User, Workspace, WorkspaceMember
from app.db.session import get_app_db
from app.main import app
from app.sql import constraint_judge, executor, generator, schema_introspector

CSV_CUSTOMERS = b"customer_id,name,password\n1,Alice,secret1\n2,Bob,secret2\n"
CSV_SECRETS = b"secret_id,note\n1,top_secret\n"


@pytest.fixture
def env(monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False)

    for module in (session_mod, routes_csv, routes_schema, routes_write, constraint_judge, executor, schema_introspector):
        monkeypatch.setattr(module, "app_engine", engine)
    monkeypatch.setattr(session_mod, "AppSessionLocal", Session)

    schema_introspector._schema_cache.clear()
    monkeypatch.setattr(llm_client, "_ask", lambda *args, **kwargs: (_ for _ in ()).throw(RuntimeError("no LLM")))

    with Session() as s:
        people = {
            n: User(name=n.title(), email=f"{n}@x.com", password_hash="x")
            for n in ("owner", "analyst", "viewer")
        }
        s.add_all(people.values())
        s.flush()
        ws = Workspace(name="Team", owner_id=people["owner"].id)
        s.add(ws)
        s.flush()
        for n, role in (("owner", "admin"), ("analyst", "analyst"), ("viewer", "viewer")):
            s.add(WorkspaceMember(workspace_id=ws.id, user_id=people[n].id, role=role))
        s.commit()
        ids = {n: u.id for n, u in people.items()}
        ws_id = ws.id

    def db_override():
        with Session() as s:
            yield s

    app.dependency_overrides[get_app_db] = db_override

    def as_user(name):
        app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(
            id=ids[name], name=name.title(), email=f"{name}@x.com"
        )
        return TestClient(app)

    def set_sql(sql_text, tables_used):
        monkeypatch.setattr(
            generator,
            "generate_sql_for_question",
            lambda question, session_id, user_id=None, workspace_id=None: generator.GenerationResult(
                sql=sql_text,
                tables_used=list(tables_used),
                schema_context="",
            ),
        )

    def set_restrictions(tables=None, columns=None):
        with Session() as s:
            ws = s.get(Workspace, ws_id)
            ws.restricted_tables = tables
            ws.restricted_columns = columns
            s.commit()

    # Upload a shared CSV as owner
    owner_client = as_user("owner")
    res = owner_client.post(
        "/api/csv/upload",
        params={"workspace_id": ws_id},
        files={"file": ("customers.csv", CSV_CUSTOMERS, "text/csv")},
    )
    assert res.status_code == 200, res.text
    customers_table = res.json()["table_name"]

    res2 = owner_client.post(
        "/api/csv/upload",
        params={"workspace_id": ws_id},
        files={"file": ("secrets.csv", CSV_SECRETS, "text/csv")},
    )
    assert res2.status_code == 200, res2.text
    secrets_table = res2.json()["table_name"]

    yield SimpleNamespace(
        as_user=as_user,
        ws=ws_id,
        ids=ids,
        engine=engine,
        customers_table=customers_table,
        secrets_table=secrets_table,
        set_sql=set_sql,
        set_restrictions=set_restrictions,
    )
    schema_introspector._schema_cache.clear()
    app.dependency_overrides.clear()


def test_viewer_can_read_data_with_masking_but_cannot_modify(env):
    # 1. Viewer CAN run SELECT queries and see masked data
    env.set_sql(f"SELECT customer_id, name, password FROM {env.customers_table} ORDER BY customer_id", [env.customers_table])
    res = env.as_user("viewer").post(
        "/api/query",
        json={"message": "show customers", "session_id": f"user-{env.ids['viewer']}", "workspace_id": env.ws},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["validation"]["passed"] is True
    assert len(body["rows"]) == 2
    assert body["rows"][0]["name"] == "Alice"
    assert body["rows"][0]["password"] == "*** hidden ***"

    # 2. Viewer CANNOT run DELETE / UPDATE / INSERT
    for write_sql in (
        f"DELETE FROM {env.customers_table} WHERE customer_id = 1",
        f"UPDATE {env.customers_table} SET name = 'Hacked' WHERE customer_id = 1",
        f"INSERT INTO {env.customers_table} (customer_id, name, password) VALUES (3, 'Eve', 'x')",
    ):
        env.set_sql(write_sql, [env.customers_table])
        res = env.as_user("viewer").post(
            "/api/query",
            json={"message": "modify data", "session_id": f"user-{env.ids['viewer']}", "workspace_id": env.ws},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["validation"]["passed"] is False
        assert body["confirmation"] is None
        assert "viewer" in body["validation"]["message"].lower()

    # Confirm rows in DB were untouched
    with env.engine.connect() as conn:
        count = conn.execute(text(f'SELECT COUNT(*) FROM "{env.customers_table}"')).scalar()
        assert count == 2


def test_viewer_cannot_confirm_even_with_valid_pending_token(env):
    # Analyst creates a pending write token, then tries to confirm as viewer (or role downgraded to viewer)
    env.set_sql(f"DELETE FROM {env.customers_table} WHERE customer_id = 1", [env.customers_table])
    analyst_session = f"user-{env.ids['analyst']}"
    res = env.as_user("analyst").post(
        "/api/query",
        json={"message": "delete alice", "session_id": analyst_session, "workspace_id": env.ws},
    )
    assert res.status_code == 200
    token = res.json()["confirmation"]["token"]

    # Downgrade analyst to viewer via owner, then try confirming
    upd = env.as_user("owner").put(
        f"/api/workspaces/{env.ws}/members/{env.ids['analyst']}",
        json={"role": "viewer"},
    )
    assert upd.status_code == 200

    confirm_res = env.as_user("analyst").post(
        "/api/query/confirm",
        json={"token": token, "session_id": analyst_session, "confirm": True},
    )
    assert confirm_res.status_code == 403

    with env.engine.connect() as conn:
        count = conn.execute(text(f'SELECT COUNT(*) FROM "{env.customers_table}"')).scalar()
        assert count == 2


def test_analyst_can_read_and_modify_but_cannot_manage_workspace(env):
    # 1. Analyst can propose and confirm a modification
    env.set_sql(
        f"UPDATE {env.customers_table} SET name = 'Alice Updated' WHERE customer_id = 1",
        [env.customers_table],
    )
    analyst_session = f"user-{env.ids['analyst']}"
    propose = env.as_user("analyst").post(
        "/api/query",
        json={"message": "rename alice", "session_id": analyst_session, "workspace_id": env.ws},
    )
    assert propose.status_code == 200
    propose_body = propose.json()
    assert propose_body["confirmation"] is not None

    confirm = env.as_user("analyst").post(
        "/api/query/confirm",
        json={"token": propose_body["confirmation"]["token"], "session_id": analyst_session, "confirm": True},
    )
    assert confirm.status_code == 200, confirm.text
    confirm_body = confirm.json()
    assert confirm_body["rows_affected"] == 1
    # Post-write table preview also preserves masking
    alice_row = next(r for r in confirm_body["rows"] if r["customer_id"] == 1)
    assert alice_row["name"] == "Alice Updated"
    assert alice_row["password"] == "*** hidden ***"

    # 2. Analyst cannot modify restricted tables
    env.set_restrictions(tables=env.secrets_table, columns="password")
    env.set_sql(f"DELETE FROM {env.secrets_table} WHERE secret_id = 1", [env.secrets_table])
    blocked = env.as_user("analyst").post(
        "/api/query",
        json={"message": "delete secret", "session_id": analyst_session, "workspace_id": env.ws},
    )
    assert blocked.status_code == 200
    assert blocked.json()["validation"]["passed"] is False
    assert blocked.json()["confirmation"] is None

    # 3. Analyst cannot perform admin actions (upload CSV, invite, update permissions)
    assert env.as_user("analyst").post(
        "/api/csv/upload",
        params={"workspace_id": env.ws},
        files={"file": ("x.csv", CSV_SECRETS, "text/csv")},
    ).status_code == 403
    assert env.as_user("analyst").post(
        f"/api/workspaces/{env.ws}/invite",
        json={"role": "viewer"},
    ).status_code == 403
    assert env.as_user("analyst").put(
        f"/api/workspaces/{env.ws}",
        json={"restricted_tables": ""},
    ).status_code == 403


def test_admin_can_do_all_including_restricted_tables(env):
    env.set_restrictions(tables=env.secrets_table, columns="password")
    env.set_sql(f"DELETE FROM {env.secrets_table} WHERE secret_id = 1", [env.secrets_table])
    owner_session = f"user-{env.ids['owner']}"

    propose = env.as_user("owner").post(
        "/api/query",
        json={"message": "delete secret 1", "session_id": owner_session, "workspace_id": env.ws},
    )
    assert propose.status_code == 200
    token = propose.json()["confirmation"]["token"]

    confirm = env.as_user("owner").post(
        "/api/query/confirm",
        json={"token": token, "session_id": owner_session, "confirm": True},
    )
    assert confirm.status_code == 200, confirm.text
    assert confirm.json()["rows_affected"] == 1
