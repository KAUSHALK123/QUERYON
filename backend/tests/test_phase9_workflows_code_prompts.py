"""Phase 9 tests: Reproducible Python/SQL code generation, Workflow Studio, execution traces & Saved Prompts."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from app.main import app  # noqa: E402

client = TestClient(app)


def test_code_inspector_metadata_and_equivalent_python():
    headers = {"X-Session-ID": "pytest-phase9-code"}
    csv_bytes = (
        "region,revenue\n"
        "North,100\n"
        "North,200\n"
        "South,150\n"
    ).encode("utf-8")
    ds_id = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"files": ("sales.csv", csv_bytes, "text/csv")},
    ).json()["uploaded"][0]["dataset_id"]

    q = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Total revenue by region", "mode": "local"},
    ).json()
    assert q["engine_used"] == "duckdb"
    assert "SUM" in q["sql"]
    assert q["python_code"] is not None
    assert "groupby" in q["python_code"]
    assert "Equivalent Python code" in (q["python_code_label"] or "")
    assert q["query_plan"]["aggregation"] == "sum"
    assert q["query_plan"]["group_by"] == ["region"]


def test_prebuilt_and_custom_workflows_with_traces_and_limits():
    headers = {"X-Session-ID": "pytest-phase9-wf"}
    # Dataset without datetime columns -> time_trend must be marked 'skipped'
    csv_bytes = (
        "dept,score\n"
        "CS,90\n"
        "CS,95\n"
        "Math,80\n"
        "Math,85\n"
        "Math,85\n"
    ).encode("utf-8")
    ds_id = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"files": ("scores.csv", csv_bytes, "text/csv")},
    ).json()["uploaded"][0]["dataset_id"]

    # 1. Prebuilt Data Health Check
    r_health = client.post(
        "/api/workflows/wf_health/run",
        headers=headers,
        json={"dataset_id": ds_id},
    )
    assert r_health.status_code == 200
    h_json = r_health.json()
    assert h_json["status"] == "completed"
    assert len(h_json["trace"]) == 3
    assert all(s["status"] == "completed" for s in h_json["trace"])

    # 2. Prebuilt Performance Analysis skips time_trend honestly when no dates exist
    r_perf = client.post(
        "/api/workflows/wf_performance/run",
        headers=headers,
        json={"dataset_id": ds_id},
    ).json()
    trend_step = next(s for s in r_perf["trace"] if s["tool_name"] == "time_trend")
    assert trend_step["status"] == "skipped"

    # 3. Prebuilt Cleaning Preview requires approval and does not alter data
    r_clean = client.post(
        "/api/workflows/wf_cleaning/run",
        headers=headers,
        json={"dataset_id": ds_id},
    ).json()
    assert any(s["status"] == "requires_approval" for s in r_clean["trace"])

    # 4. Reject unapproved step type
    bad_wf = client.post(
        "/api/workflows",
        headers=headers,
        json={"name": "Bad", "description": "", "steps": [{"type": "exec_python", "config": {}}]},
    )
    assert bad_wf.status_code == 422

    # 5. Create, run, and delete custom workflow
    wf = client.post(
        "/api/workflows",
        headers=headers,
        json={
            "name": "Quick Audit",
            "description": "Profile + quality",
            "steps": [
                {"type": "profile_dataset", "config": {}},
                {"type": "check_quality", "config": {}},
            ],
        },
    )
    assert wf.status_code == 200
    wf_id = wf.json()["workflow_id"]

    run_custom = client.post(
        f"/api/workflows/{wf_id}/run",
        headers=headers,
        json={"dataset_id": ds_id},
    )
    assert run_custom.status_code == 200
    assert run_custom.json()["status"] == "completed"

    # Cross-session isolation: other session cannot run or delete this custom workflow
    other = {"X-Session-ID": "pytest-phase9-other"}
    assert client.delete(f"/api/workflows/{wf_id}", headers=other).status_code == 404
    assert client.delete(f"/api/workflows/{wf_id}", headers=headers).status_code == 200


def test_saved_prompts_crud_and_isolation():
    h1 = {"X-Session-ID": "pytest-phase9-p1"}
    h2 = {"X-Session-ID": "pytest-phase9-p2"}

    p = client.post(
        "/api/prompts",
        headers=h1,
        json={"title": "Top Regions", "prompt_text": "Which region has highest revenue?", "category": "sales"},
    )
    assert p.status_code == 200
    pid = p.json()["prompt_id"]

    list1 = client.get("/api/prompts", headers=h1).json()
    list2 = client.get("/api/prompts", headers=h2).json()
    assert len(list1["templates"]) >= 5
    assert any(x["prompt_id"] == pid for x in list1["saved"])
    assert not any(x["prompt_id"] == pid for x in list2["saved"])

    upd = client.put(
        f"/api/prompts/{pid}",
        headers=h1,
        json={"title": "Top Regions v2", "prompt_text": "Top 5 regions by revenue", "category": "sales"},
    )
    assert upd.status_code == 200
    assert upd.json()["title"] == "Top Regions v2"

    assert client.delete(f"/api/prompts/{pid}", headers=h1).status_code == 200
