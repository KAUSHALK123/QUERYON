import pytest


@pytest.fixture(autouse=True)
def _default_legacy_test_auth(request, monkeypatch):
    """Run non-auth-suite tests in legacy session mode even when .env enables Supabase Auth."""
    if "test_phase8_auth_rbac" in request.node.nodeid:
        return
    monkeypatch.setenv("AUTH_REQUIRED", "false")
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_JWT_SECRET", raising=False)
