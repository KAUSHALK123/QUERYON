"""Phase 3 tests: SQLite chat workspaces, conversational memory, insights, modes, and workflows."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.chat_store import chat_store  # noqa: E402
from app.main import app  # noqa: E402
from app.nlp.router import usage_tracker  # noqa: E402
from app.session_store import session_store  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True)
def clean_phase3_state():
    usage_tracker.reset()
    yield
    session_store.clear_session("p3-session-a")
    session_store.clear_session("p3-session-b")
    chat_store.clear_session_data("p3-session-a")
    chat_store.clear_session_data("p3-session-b")


def _load_sample(name: str, session_id: str = "p3-session-a") -> str:
    resp = client.post(
        f"/api/datasets/samples/{name}",
        headers={"X-Session-ID": session_id},
    )
    assert resp.status_code == 200
    return resp.json()["dataset_id"]


def test_sqlite_multi_chat_workspaces_and_isolation():
    sales_id = _load_sample("sales_data.csv", "p3-session-a")
    stu_id = _load_sample("student_performance.csv", "p3-session-a")

    c1 = client.post(
        "/api/chats",
        json={"dataset_id": sales_id, "title": "Sales Deep Dive"},
        headers={"X-Session-ID": "p3-session-a"},
    )
    assert c1.status_code == 200
    chat_id_1 = c1.json()["chat_id"]

    c2 = client.post(
        "/api/chats",
        json={"dataset_id": stu_id, "title": "Student Review"},
        headers={"X-Session-ID": "p3-session-a"},
    )
    assert c2.status_code == 200
    chat_id_2 = c2.json()["chat_id"]

    # Session B cannot see or access Session A's chats
    list_b = client.get("/api/chats", headers={"X-Session-ID": "p3-session-b"}).json()
    assert list_b == []
    forbidden = client.get(f"/api/chats/{chat_id_1}", headers={"X-Session-ID": "p3-session-b"})
    assert forbidden.status_code == 404

    # Rename chat 1
    renamed = client.patch(
        f"/api/chats/{chat_id_1}",
        json={"title": "Q1-Q2 Sales"},
        headers={"X-Session-ID": "p3-session-a"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Q1-Q2 Sales"

    # Delete chat 2
    del_resp = client.delete(f"/api/chats/{chat_id_2}", headers={"X-Session-ID": "p3-session-a"})
    assert del_resp.status_code == 200
    assert len(client.get("/api/chats", headers={"X-Session-ID": "p3-session-a"}).json()) == 1


def test_conversational_memory_followups_and_context_reset():
    sales_id = _load_sample("sales_data.csv", "p3-session-a")
    stu_id = _load_sample("student_performance.csv", "p3-session-a")

    chat = client.post(
        "/api/chats",
        json={"dataset_id": sales_id, "title": "Follow-up Test"},
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    chat_id = chat["chat_id"]

    # Turn 1: Which region generated the highest revenue?
    r1 = client.post(
        f"/api/datasets/{sales_id}/query",
        json={"question": "Which region generated the highest revenue?", "chat_id": chat_id},
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert r1["rows"][0]["region"] == "North"

    # Turn 2: Show its monthly trend -> resolves 'its' to region='North'
    r2 = client.post(
        f"/api/datasets/{sales_id}/query",
        json={"question": "Show its monthly trend", "chat_id": chat_id},
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert r2["route"] == "deterministic"
    assert r2["sql_params"] == ["North"]
    assert r2["chart"]["chart_type"] == "line"
    assert r2["provenance"]["source_dataset"] == "sales_data.csv"

    # Turn 3: Compare it with South -> compares North vs South
    r3 = client.post(
        f"/api/datasets/{sales_id}/query",
        json={"question": "Compare it with South", "chat_id": chat_id},
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert r3["route"] == "deterministic"
    assert set(r3["sql_params"]) == {"North", "South"}
    assert len(r3["rows"]) == 2

    # Turn 4: Display that as a pie chart -> converts previous plan to pie chart
    r4 = client.post(
        f"/api/datasets/{sales_id}/query",
        json={"question": "Display that as a pie chart", "chat_id": chat_id},
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert r4["chart"]["chart_type"] == "pie"

    # Turn 5: Generate SQL for that
    r5 = client.post(
        f"/api/datasets/{sales_id}/query",
        json={"question": "Generate SQL for that", "chat_id": chat_id},
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert "SELECT" in r5["sql"]

    # Switch dataset on chat -> resets analytical context
    client.put(
        f"/api/chats/{chat_id}/dataset",
        json={"dataset_id": stu_id},
        headers={"X-Session-ID": "p3-session-a"},
    )
    r_ambig = client.post(
        f"/api/datasets/{stu_id}/query",
        json={"question": "Show its monthly trend", "chat_id": chat_id},
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert r_ambig["route"] == "clarification"


def test_insights_anomaly_explanations_and_grounded_diagnostics():
    sales_id = _load_sample("sales_data.csv", "p3-session-a")

    ins = client.get(
        f"/api/datasets/{sales_id}/insights",
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert len(ins["insights"]) >= 3
    assert any(i["category"] == "performance" for i in ins["insights"])

    anom = client.get(
        f"/api/datasets/{sales_id}/anomalies",
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    rev_out = next(a for a in anom["anomalies"] if a["column"] == "revenue")
    assert rev_out["excess_amount"] > 0
    assert rev_out["implication"] != ""

    # Grounded entity diagnostic: "Why is Mouse underperforming?"
    diag = client.post(
        f"/api/datasets/{sales_id}/query",
        json={"question": "Why is Mouse underperforming?", "mode": "smart"},
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert "Mouse" in diag["answer"]
    assert "Limitation:" in diag["answer"]
    assert len(diag["workflow_steps"]) >= 1


def test_analysis_modes_local_vs_deep():
    sales_id = _load_sample("sales_data.csv", "p3-session-a")

    # Local mode guarantees 0 LLM calls even on unrecognized phrasing
    r_local = client.post(
        f"/api/datasets/{sales_id}/query",
        json={
            "question": "Synthesize multi-dimensional elasticity across cohorts",
            "mode": "local",
        },
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert r_local["llm_called"] is False
    assert r_local["mode"] == "local"
    assert r_local["route"] == "unsupported"

    # Deep mode executes bounded controlled multi-tool workflow
    r_deep = client.post(
        f"/api/datasets/{sales_id}/query",
        json={"question": "Run dataset health check", "mode": "deep"},
        headers={"X-Session-ID": "p3-session-a"},
    ).json()
    assert r_deep["mode"] == "deep"
    assert 1 <= len(r_deep["workflow_steps"]) <= 4
    executed_tools = {s["tool"] for s in r_deep["workflow_steps"]}
    assert {"get_dataset_summary", "get_data_quality", "detect_anomalies"}.issubset(executed_tools)
