"""
Workspace Management API

GET    /api/workspaces                      — list my workspaces
POST   /api/workspaces                      — create a workspace
GET    /api/workspaces/{id}                 — get one workspace
PUT    /api/workspaces/{id}                 — update (admin/owner)
DELETE /api/workspaces/{id}                 — delete (owner only)

GET    /api/workspaces/{id}/members         — list members
DELETE /api/workspaces/{id}/members/{uid}   — remove member
PUT    /api/workspaces/{id}/members/{uid}   — change role

POST   /api/workspaces/{id}/invite          — send/generate invite
GET    /api/workspaces/join/{token}         — join via invite link (returns workspace info)
POST   /api/workspaces/join/{token}         — accept invite (creates membership)

GET    /api/workspaces/{id}/history         — workspace query history (role-filtered)
"""

import secrets
from datetime import datetime, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.deps import get_current_user
from app.db.models import QueryHistory, User, Workspace, WorkspaceInvite, WorkspaceMember
from app.db.session import get_app_db

router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])

RoleType = Literal["admin", "analyst", "viewer"]

INVITE_EXPIRY_HOURS = 72


# ─────────────────────── helpers ───────────────────────

def _get_workspace_or_404(ws_id: str, db: Session) -> Workspace:
    ws = db.get(Workspace, ws_id)
    if ws is None:
        raise HTTPException(404, "Workspace not found.")
    return ws


def _get_membership(ws_id: str, user_id: str, db: Session) -> Optional[WorkspaceMember]:
    return (
        db.query(WorkspaceMember)
        .filter(WorkspaceMember.workspace_id == ws_id, WorkspaceMember.user_id == user_id)
        .first()
    )


def _require_member(ws_id: str, user: User, db: Session) -> WorkspaceMember:
    ws = _get_workspace_or_404(ws_id, db)
    # Owner always has access
    if ws.owner_id == user.id:
        # Ensure owner has an admin membership row
        m = _get_membership(ws_id, user.id, db)
        if m is None:
            m = WorkspaceMember(workspace_id=ws_id, user_id=user.id, role="admin")
            db.add(m)
            db.commit()
            db.refresh(m)
        return m
    m = _get_membership(ws_id, user.id, db)
    if m is None:
        raise HTTPException(403, "You are not a member of this workspace.")
    return m


def _require_admin(ws_id: str, user: User, db: Session) -> WorkspaceMember:
    m = _require_member(ws_id, user, db)
    ws = db.get(Workspace, ws_id)
    role = (m.role or "").strip().lower()
    if ws.owner_id != user.id and role != "admin":
        raise HTTPException(403, "Only admins can perform this action.")
    return m


def _require_write_access(ws_id: str, user: User, db: Session) -> WorkspaceMember:
    """Allow workspace owner, admins, and analysts to modify data; block viewers."""
    m = _require_member(ws_id, user, db)
    ws = db.get(Workspace, ws_id)
    role = (m.role or "").strip().lower()
    if ws.owner_id != user.id and role not in ("admin", "analyst"):
        raise HTTPException(403, "Viewers have read-only access and cannot modify data.")
    return m


def workspace_restrictions(ws: Optional[Workspace], role: str, user_id: str) -> tuple[Optional[set[str]], Optional[set[str]]]:
    """Return (restricted_tables, restricted_columns) for non-admin workspace members."""
    if ws is None or ws.owner_id == user_id or role == "admin":
        return None, None
    tables = {t.strip().lower() for t in ws.restricted_tables.split(",") if t.strip()} if ws.restricted_tables else None
    cols = {c.strip().lower() for c in ws.restricted_columns.split(",") if c.strip()} if ws.restricted_columns else None
    return tables or None, cols or None


def workspace_admin_ids(ws: Workspace, db: Session) -> set[str]:
    """Owner + everyone with the admin role. Only these people may put files in a workspace."""
    rows = (
        db.query(WorkspaceMember.user_id, WorkspaceMember.role)
        .filter(WorkspaceMember.workspace_id == ws.id)
        .all()
    )
    admin_ids = {
        user_id for user_id, role in rows
        if (role or "").strip().lower() == "admin"
    }
    return admin_ids | {ws.owner_id}


def _member_out(m: WorkspaceMember, db: Session) -> dict:
    user = db.get(User, m.user_id)
    return {
        "user_id": m.user_id,
        "name": user.name if user else "Unknown",
        "email": user.email if user else "",
        "role": m.role,
        "joined_at": m.joined_at.isoformat() if m.joined_at else None,
    }


def _workspace_out(ws: Workspace, member_role: Optional[str] = None) -> dict:
    return {
        "id": ws.id,
        "name": ws.name,
        "description": ws.description,
        "owner_id": ws.owner_id,
        "restricted_tables": ws.restricted_tables,
        "restricted_columns": ws.restricted_columns,
        "created_at": ws.created_at.isoformat(),
        "role": member_role,
    }


# ─────────────────────── schemas ───────────────────────

class CreateWorkspaceRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: Optional[str] = Field(None, max_length=300)
    restricted_tables: Optional[str] = None
    restricted_columns: Optional[str] = None


class UpdateWorkspaceRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=80)
    description: Optional[str] = Field(None, max_length=300)
    restricted_tables: Optional[str] = None
    restricted_columns: Optional[str] = None


class InviteRequest(BaseModel):
    email: Optional[str] = None
    role: RoleType = "viewer"


class UpdateRoleRequest(BaseModel):
    role: RoleType


# ─────────────────────── workspace CRUD ───────────────────────

@router.get("")
def list_workspaces(
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    owned = db.query(Workspace).filter(Workspace.owner_id == current_user.id).all()
    member_of = (
        db.query(WorkspaceMember)
        .filter(WorkspaceMember.user_id == current_user.id)
        .all()
    )
    member_ws_ids = {m.workspace_id: m.role for m in member_of}

    result = []
    seen = set()
    for ws in owned:
        seen.add(ws.id)
        result.append(_workspace_out(ws, member_role="admin"))
    for ws_id, role in member_ws_ids.items():
        if ws_id in seen:
            continue
        ws = db.get(Workspace, ws_id)
        if ws:
            result.append(_workspace_out(ws, member_role=role))
    return result


@router.post("", status_code=201)
def create_workspace(
    payload: CreateWorkspaceRequest,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    ws = Workspace(
        name=payload.name,
        description=payload.description,
        restricted_tables=payload.restricted_tables,
        restricted_columns=payload.restricted_columns,
        owner_id=current_user.id,
    )
    db.add(ws)
    db.flush()
    # Auto-add owner as admin member
    member = WorkspaceMember(workspace_id=ws.id, user_id=current_user.id, role="admin")
    db.add(member)
    db.commit()
    db.refresh(ws)
    return _workspace_out(ws, member_role="admin")


@router.get("/join/{token}")
def preview_invite(token: str, db: Session = Depends(get_app_db)):
    """Return workspace info for the invite landing page (no auth required)."""
    invite = db.query(WorkspaceInvite).filter(WorkspaceInvite.token == token).first()
    if invite is None or invite.used:
        raise HTTPException(404, "Invite link is invalid or has already been used.")
    if invite.expires_at < datetime.utcnow():
        raise HTTPException(410, "This invite link has expired.")
    ws = db.get(Workspace, invite.workspace_id)
    if ws is None:
        raise HTTPException(404, "Workspace not found.")
    return {"workspace_name": ws.name, "role": invite.role, "token": token}


@router.post("/join/{token}", status_code=201)
def accept_invite(
    token: str,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    invite = db.query(WorkspaceInvite).filter(WorkspaceInvite.token == token).first()
    if invite is None or invite.used:
        raise HTTPException(404, "Invite link is invalid or has already been used.")
    if invite.expires_at < datetime.utcnow():
        raise HTTPException(410, "This invite link has expired.")

    ws = _get_workspace_or_404(invite.workspace_id, db)

    # If already a member, just return
    existing = _get_membership(invite.workspace_id, current_user.id, db)
    if existing:
        return {"status": "already_member", "workspace": _workspace_out(ws, existing.role)}

    member = WorkspaceMember(
        workspace_id=invite.workspace_id,
        user_id=current_user.id,
        role=invite.role,
        invited_by=invite.created_by,
    )
    db.add(member)
    invite.used = True
    db.commit()
    db.refresh(member)
    return {"status": "joined", "workspace": _workspace_out(ws, member.role)}


@router.get("/{workspace_id}")
def get_workspace(
    workspace_id: str,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    ws = _get_workspace_or_404(workspace_id, db)
    m = _require_member(workspace_id, current_user, db)
    return _workspace_out(ws, m.role)


@router.put("/{workspace_id}")
def update_workspace(
    workspace_id: str,
    payload: UpdateWorkspaceRequest,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    ws = _get_workspace_or_404(workspace_id, db)
    _require_admin(workspace_id, current_user, db)
    if payload.name is not None:
        ws.name = payload.name
    if payload.description is not None:
        ws.description = payload.description
    if payload.restricted_tables is not None:
        ws.restricted_tables = payload.restricted_tables
    if payload.restricted_columns is not None:
        ws.restricted_columns = payload.restricted_columns
    db.commit()
    db.refresh(ws)
    return _workspace_out(ws, member_role="admin")


@router.delete("/{workspace_id}")
def delete_workspace(
    workspace_id: str,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    ws = _get_workspace_or_404(workspace_id, db)
    if ws.owner_id != current_user.id:
        raise HTTPException(403, "Only the workspace owner can delete it.")
    db.query(WorkspaceMember).filter(WorkspaceMember.workspace_id == workspace_id).delete()
    db.query(WorkspaceInvite).filter(WorkspaceInvite.workspace_id == workspace_id).delete()
    db.delete(ws)
    db.commit()
    return {"status": "deleted"}


# ─────────────────────── members ───────────────────────

@router.get("/{workspace_id}/members")
def list_members(
    workspace_id: str,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    _require_member(workspace_id, current_user, db)
    members = db.query(WorkspaceMember).filter(WorkspaceMember.workspace_id == workspace_id).all()
    return [_member_out(m, db) for m in members]


@router.put("/{workspace_id}/members/{user_id}")
def update_member_role(
    workspace_id: str,
    user_id: str,
    payload: UpdateRoleRequest,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(workspace_id, current_user, db)
    ws = _get_workspace_or_404(workspace_id, db)
    if user_id == ws.owner_id:
        raise HTTPException(400, "Cannot change the owner's role.")
    m = _get_membership(workspace_id, user_id, db)
    if m is None:
        raise HTTPException(404, "Member not found.")
    m.role = payload.role
    db.commit()
    return _member_out(m, db)


@router.delete("/{workspace_id}/members/{user_id}")
def remove_member(
    workspace_id: str,
    user_id: str,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(workspace_id, current_user, db)
    ws = _get_workspace_or_404(workspace_id, db)
    if user_id == ws.owner_id:
        raise HTTPException(400, "Cannot remove the workspace owner.")
    m = _get_membership(workspace_id, user_id, db)
    if m is None:
        raise HTTPException(404, "Member not found.")
    db.delete(m)
    db.commit()
    return {"status": "removed"}


# ─────────────────────── invites ───────────────────────

@router.post("/{workspace_id}/invite")
def create_invite(
    workspace_id: str,
    payload: InviteRequest,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    _require_admin(workspace_id, current_user, db)
    _get_workspace_or_404(workspace_id, db)

    token = secrets.token_urlsafe(32)
    invite = WorkspaceInvite(
        workspace_id=workspace_id,
        token=token,
        email=payload.email,
        role=payload.role,
        expires_at=datetime.utcnow() + timedelta(hours=INVITE_EXPIRY_HOURS),
        created_by=current_user.id,
    )
    db.add(invite)
    db.commit()
    db.refresh(invite)
    return {
        "token": token,
        "invite_link": f"/join/{token}",
        "role": payload.role,
        "expires_at": invite.expires_at.isoformat(),
    }


# ─────────────────────── workspace history ───────────────────────

@router.get("/{workspace_id}/history")
def workspace_history(
    workspace_id: str,
    limit: int = 50,
    db: Session = Depends(get_app_db),
    current_user: User = Depends(get_current_user),
):
    m = _require_member(workspace_id, current_user, db)

    query = db.query(QueryHistory).filter(
        QueryHistory.workspace_id == workspace_id,
        QueryHistory.is_deleted == False,  # noqa: E712
    )

    # Viewers and analysts see all workspace history; filtering can be extended later
    rows = query.order_by(QueryHistory.created_at.desc()).limit(limit).all()

    result = []
    for r in rows:
        item = {
            "id": r.id,
            "question": r.question,
            "generated_sql": r.generated_sql if m.role in ("admin", "analyst") else None,
            "is_blocked": r.is_blocked,
            "rows_returned": r.rows_returned,
            "execution_time_ms": r.execution_time_ms,
            "created_at": r.created_at.isoformat(),
        }
        result.append(item)
    return result
