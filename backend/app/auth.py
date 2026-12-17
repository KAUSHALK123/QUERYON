"""Supabase JWT authentication, RBAC role checks, and resource ownership enforcement."""

import os
from typing import Literal, Optional

from fastapi import Depends, Header, HTTPException
import jwt
from jwt import PyJWKClient
from pydantic import BaseModel

from app.chat_store import chat_store
from app.session_store import StoredDataset, session_store

Role = Literal["admin", "analyst", "viewer"]

_jwks_client: Optional[PyJWKClient] = None


class AuthenticatedUser(BaseModel):
    user_id: str
    email: str
    name: str
    role: Role
    is_active: bool = True
    auth_mode: Literal["jwt", "legacy_session"] = "jwt"


def is_auth_configured() -> bool:
    return bool(
        os.getenv("SUPABASE_URL", "").strip()
        or os.getenv("SUPABASE_JWT_SECRET", "").strip()
        or os.getenv("AUTH_REQUIRED", "").strip().lower() == "true"
    )


def _get_jwks_client(supabase_url: str) -> PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        jwks_url = f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        _jwks_client = PyJWKClient(jwks_url, cache_keys=True)
    return _jwks_client


def decode_supabase_jwt(token: str) -> dict:
    """Verify Supabase JWT signature, expiration, audience, and issuer."""
    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    jwt_secret = os.getenv("SUPABASE_JWT_SECRET", "").strip()
    expected_iss = f"{supabase_url}/auth/v1" if supabase_url else None

    try:
        header = jwt.get_unverified_header(token)
        alg = header.get("alg", "HS256")
        options = {
            "verify_signature": True,
            "verify_exp": True,
            "verify_aud": True,
            "verify_iss": bool(expected_iss),
        }
        kwargs: dict = {"audience": "authenticated", "options": options}
        if expected_iss:
            kwargs["issuer"] = expected_iss

        if alg.startswith("HS"):
            if not jwt_secret:
                raise HTTPException(status_code=401, detail="Server JWT secret not configured.")
            return jwt.decode(token, jwt_secret, algorithms=[alg], **kwargs)
        if not supabase_url:
            raise HTTPException(status_code=401, detail="Supabase URL not configured for asymmetric JWT verification.")
        signing_key = _get_jwks_client(supabase_url).get_signing_key_from_jwt(token)
        return jwt.decode(token, signing_key.key, algorithms=[alg], **kwargs)
    except HTTPException:
        raise
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.") from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=401, detail=f"Invalid authentication token: {exc}") from exc


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    x_session_id: Optional[str] = Header(default=None),
) -> AuthenticatedUser:
    """Resolve authenticated user from Supabase Bearer JWT (or legacy session only when auth is unconfigured)."""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        if not token:
            raise HTTPException(status_code=401, detail="Empty Bearer token.")
        claims = decode_supabase_jwt(token)
        user_id = str(claims.get("sub") or "").strip()
        email = str(claims.get("email") or "").strip().lower()
        if not user_id or not email:
            raise HTTPException(status_code=401, detail="Token missing required subject or email claim.")
        meta = claims.get("user_metadata") or {}
        name = str(meta.get("full_name") or meta.get("name") or email.split("@")[0])

        # Initial admin provisioning ONLY via secure server-side env var (never from client metadata!)
        init_admin = os.getenv("INITIAL_ADMIN_EMAIL", "").strip().lower()
        default_role: Role = "admin" if (init_admin and email == init_admin) else "analyst"

        record = chat_store.upsert_user(user_id=user_id, email=email, name=name, default_role=default_role)
        if not record["is_active"]:
            raise HTTPException(status_code=403, detail="Your account has been deactivated by an administrator.")
        return AuthenticatedUser(
            user_id=record["user_id"],
            email=record["email"],
            name=record["name"],
            role=record["role"],
            is_active=record["is_active"],
            auth_mode="jwt",
        )

    # Reject unauthenticated requests whenever Supabase / Auth is configured
    if is_auth_configured():
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")

    # Local/pytest fallback when Supabase is not yet configured (never grants admin)
    if not x_session_id or not x_session_id.strip():
        raise HTTPException(status_code=400, detail="Missing X-Session-ID header.")
    return AuthenticatedUser(
        user_id=x_session_id.strip(),
        email="local-session@queryon.local",
        name="Local Analyst",
        role="analyst",
        is_active=True,
        auth_mode="legacy_session",
    )


def require_writer(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    """Block read-only Viewer role from mutating or uploading datasets."""
    if user.role == "viewer":
        raise HTTPException(
            status_code=403,
            detail="Viewer role is read-only and cannot upload, modify, clean, join, or delete datasets.",
        )
    return user


def require_admin(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
    """Strictly require an authenticated JWT Admin user (never allowed in legacy session mode)."""
    if user.auth_mode != "jwt" or user.role != "admin":
        raise HTTPException(status_code=403, detail="Administrator role required.")
    return user


def get_authorized_dataset(
    user: AuthenticatedUser,
    dataset_id: str,
    write: bool = False,
) -> StoredDataset:
    """Enforce ownership or explicit read grant for a dataset."""
    if write and user.role == "viewer":
        raise HTTPException(status_code=403, detail="Viewer role cannot modify or delete datasets.")

    # 1. Direct owner lookup
    try:
        return session_store.get_dataset(user.user_id, dataset_id)
    except KeyError:
        pass

    # 2. Explicit read grant lookup (e.g., Viewer or shared Analyst; Admins do NOT bypass!)
    if not write and chat_store.has_dataset_grant(dataset_id, user.user_id):
        found = session_store.find_dataset_by_id(dataset_id)
        if found is not None:
            return found

    raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found or not authorized.")
