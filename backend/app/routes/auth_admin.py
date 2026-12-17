"""Authentication status, session claim, dataset grants, and Admin RBAC endpoints."""

from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from app.auth import (
    AuthenticatedUser,
    get_authorized_dataset,
    get_current_user,
    is_auth_configured,
    require_admin,
    require_writer,
)
from app.chat_store import chat_store
from app.nlp.router import usage_tracker
from app.session_store import session_store

router = APIRouter(tags=["auth-and-admin"])


class GrantDatasetRequest(BaseModel):
    grantee_email: str
    permission: Literal["read"] = "read"


class RoleUpdateRequest(BaseModel):
    role: Literal["admin", "analyst", "viewer"]


class StatusUpdateRequest(BaseModel):
    is_active: bool


@router.get("/api/auth/me")
def get_me(user: AuthenticatedUser = Depends(get_current_user)) -> dict:
    return {
        "user": user.model_dump(),
        "supabase_configured": is_auth_configured(),
    }


@router.post("/api/auth/claim-session")
def claim_anonymous_session(
    user: AuthenticatedUser = Depends(require_writer),
    x_session_id: Optional[str] = Header(default=None),
) -> dict:
    """Explicitly migrate prior anonymous X-Session-ID datasets/chats to the signed-in user."""
    if user.auth_mode != "jwt":
        raise HTTPException(status_code=400, detail="Sign in with an authenticated account to claim a session.")
    if not x_session_id or not x_session_id.strip():
        raise HTTPException(status_code=400, detail="Missing X-Session-ID header to claim.")
    old_sid = x_session_id.strip()
    moved_ds = session_store.claim_session_datasets(old_sid, user.user_id)
    moved_chats = chat_store.claim_legacy_session_ownership(old_sid, user.user_id)
    chat_store.record_audit_event(
        user.user_id,
        "claim_session",
        target=old_sid,
        detail=f"Claimed {moved_ds} dataset(s) and {moved_chats} chat/pin record(s).",
    )
    return {"moved_datasets": moved_ds, "moved_records": moved_chats}


@router.post("/api/datasets/{dataset_id}/grants")
def grant_dataset_read_access(
    dataset_id: str,
    body: GrantDatasetRequest,
    user: AuthenticatedUser = Depends(require_writer),
) -> dict:
    """Allow dataset owner to grant explicit read-only access to a Viewer/Analyst."""
    entry = get_authorized_dataset(user, dataset_id, write=True)
    if entry.session_id != user.user_id:
        raise HTTPException(status_code=403, detail="Only the dataset owner can grant access.")
    target = chat_store.get_user_by_email(body.grantee_email)
    if not target:
        raise HTTPException(status_code=404, detail=f"No registered user found with email '{body.grantee_email}'.")
    grant = chat_store.grant_dataset_access(dataset_id, target["user_id"], user.user_id, body.permission)
    chat_store.record_audit_event(
        user.user_id,
        "grant_dataset_access",
        target=dataset_id,
        detail=f"Granted {body.permission} to {target['email']}",
    )
    return grant


@router.get("/api/admin/overview")
def admin_overview(admin: AuthenticatedUser = Depends(require_admin)) -> dict:
    """Return non-sensitive system overview metrics for authorized administrators."""
    users = chat_store.list_users()
    usage = usage_tracker.summary()
    return {
        "health": "ok",
        "registered_users": len(users),
        "active_users": sum(1 for u in users if u["is_active"]),
        "active_datasets": session_store.total_dataset_count(),
        "analytical_requests": usage.total_questions,
        "llm_requests": usage.llm_calls,
        "llm_tokens_used": usage.prompt_tokens + usage.completion_tokens,
        "audit_events": chat_store.list_audit_events(limit=25),
    }


@router.get("/api/admin/users")
def admin_list_users(admin: AuthenticatedUser = Depends(require_admin)) -> dict:
    return {"users": chat_store.list_users()}


@router.patch("/api/admin/users/{user_id}/role")
def admin_update_user_role(
    user_id: str,
    body: RoleUpdateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict:
    if user_id == admin.user_id and body.role != "admin":
        raise HTTPException(status_code=400, detail="Administrators cannot demote their own active account.")
    try:
        updated = chat_store.update_user_role(user_id, body.role)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    chat_store.record_audit_event(
        admin.user_id,
        "update_user_role",
        target=user_id,
        detail=f"Role changed to {body.role}",
    )
    return {"user": updated}


@router.patch("/api/admin/users/{user_id}/status")
def admin_update_user_status(
    user_id: str,
    body: StatusUpdateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
) -> dict:
    if user_id == admin.user_id and not body.is_active:
        raise HTTPException(status_code=400, detail="Administrators cannot deactivate their own account.")
    try:
        updated = chat_store.update_user_status(user_id, body.is_active)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    chat_store.record_audit_event(
        admin.user_id,
        "update_user_status",
        target=user_id,
        detail=f"is_active={body.is_active}",
    )
    return {"user": updated}
