"""Phase 8 tests: Supabase JWT verification, RBAC (Admin/Analyst/Viewer), grants, and session migration."""

from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys

from fastapi.testclient import TestClient
import jwt

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from app.main import app  # noqa: E402

client = TestClient(app)

TEST_SECRET = "unit-test-supabase-jwt-secret-32-chars-min!"


def _make_jwt(
    sub: str,
    email: str,
    *,
    name: str = "Test User",
    role_meta: str | None = None,
    exp_delta_sec: int = 3600,
    secret: str = TEST_SECRET,
) -> str:
    now = datetime.now(timezone.utc)
    payload: dict = {
        "sub": sub,
        "email": email,
        "aud": "authenticated",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=exp_delta_sec)).timestamp()),
        "user_metadata": {"name": name},
    }
    if role_meta is not None:
        payload["user_metadata"]["role"] = role_meta
    return jwt.encode(payload, secret, algorithm="HS256")


def test_auth_required_rejects_missing_expired_and_invalid_tokens(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_SECRET)
    monkeypatch.setenv("AUTH_REQUIRED", "true")

    # Missing token -> 401
    assert client.get("/api/datasets").status_code == 401
    assert client.get("/api/auth/me").status_code == 401

    # Expired token -> 401
    expired = _make_jwt("u_exp", "exp@queryon.dev", exp_delta_sec=-60)
    assert client.get("/api/datasets", headers={"Authorization": f"Bearer {expired}"}).status_code == 401

    # Wrong signature -> 401
    bad_sig = _make_jwt("u_bad", "bad@queryon.dev", secret="wrong-secret-key-1234567890abcdef")
    assert client.get("/api/datasets", headers={"Authorization": f"Bearer {bad_sig}"}).status_code == 401


def test_rbac_roles_grants_and_privilege_escalation_prevention(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.setenv("SUPABASE_JWT_SECRET", TEST_SECRET)
    monkeypatch.setenv("INITIAL_ADMIN_EMAIL", "admin@queryon.dev")
    monkeypatch.setenv("AUTH_REQUIRED", "true")

    admin_tok = _make_jwt("u_admin_1", "admin@queryon.dev", name="Admin")
    # Analyst tries to escalate via user_metadata.role="admin" -> MUST be ignored!
    analyst_tok = _make_jwt("u_analyst_1", "analyst@queryon.dev", name="Analyst", role_meta="admin")
    viewer_tok = _make_jwt("u_viewer_1", "viewer@queryon.dev", name="Viewer")

    h_admin = {"Authorization": f"Bearer {admin_tok}"}
    h_analyst = {"Authorization": f"Bearer {analyst_tok}"}
    h_viewer = {"Authorization": f"Bearer {viewer_tok}"}

    # Verify assigned roles via /api/auth/me
    me_admin = client.get("/api/auth/me", headers=h_admin).json()["user"]
    me_analyst = client.get("/api/auth/me", headers=h_analyst).json()["user"]
    assert me_admin["role"] == "admin"
    assert me_analyst["role"] == "analyst"

    # Bootstrap viewer user record, then Admin sets viewer_tok's role to 'viewer'
    client.get("/api/auth/me", headers=h_viewer)
    # Analyst cannot access admin endpoints
    assert client.get("/api/admin/users", headers=h_analyst).status_code == 403
    assert client.patch("/api/admin/users/u_viewer_1/role", headers=h_analyst, json={"role": "admin"}).status_code == 403

    # Admin updates u_viewer_1 to viewer
    r_role = client.patch("/api/admin/users/u_viewer_1/role", headers=h_admin, json={"role": "viewer"})
    assert r_role.status_code == 200
    assert r_role.json()["user"]["role"] == "viewer"

    # Analyst uploads a private CSV
    up = client.post(
        "/api/datasets/upload",
        headers=h_analyst,
        files={"files": ("sales.csv", b"region,revenue\nNorth,100\nSouth,200\n", "text/csv")},
    )
    assert up.status_code == 200
    ds_id = up.json()["uploaded"][0]["dataset_id"]

    # Viewer cannot upload, delete, or read ungranted dataset
    assert client.post(
        "/api/datasets/upload",
        headers=h_viewer,
        files={"files": ("x.csv", b"a,b\n1,2\n", "text/csv")},
    ).status_code == 403
    assert client.get(f"/api/datasets/{ds_id}/profile", headers=h_viewer).status_code == 404
    assert client.delete(f"/api/datasets/{ds_id}", headers=h_viewer).status_code == 403

    # Admin does NOT automatically get unrestricted access to Analyst's private dataset!
    assert client.get(f"/api/datasets/{ds_id}/profile", headers=h_admin).status_code == 404

    # Analyst explicitly grants read access to Viewer
    g = client.post(
        f"/api/datasets/{ds_id}/grants",
        headers=h_analyst,
        json={"grantee_email": "viewer@queryon.dev", "permission": "read"},
    )
    assert g.status_code == 200

    # Now Viewer CAN read and query, but STILL cannot delete or clean!
    assert client.get(f"/api/datasets/{ds_id}/profile", headers=h_viewer).status_code == 200
    assert client.post(
        f"/api/datasets/{ds_id}/query",
        headers=h_viewer,
        json={"question": "Total revenue", "mode": "local"},
    ).status_code == 200
    assert client.delete(f"/api/datasets/{ds_id}", headers=h_viewer).status_code == 403
    assert client.post(
        f"/api/datasets/{ds_id}/clean",
        headers=h_viewer,
        json={"drop_duplicates": True, "preview_only": True},
    ).status_code == 403

    # Admin overview returns non-sensitive aggregate counts + audit events
    ov = client.get("/api/admin/overview", headers=h_admin)
    assert ov.status_code == 200
    ov_json = ov.json()
    assert ov_json["registered_users"] >= 3
    assert ov_json["active_datasets"] >= 1
    assert any(e["action"] == "grant_dataset_access" for e in ov_json["audit_events"])
