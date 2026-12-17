"""Phase 4 tests: caching, multi-file joins, cleaning, HTML export, pins, correlation, scope & 30-q evaluation."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.chat_store import chat_store  # noqa: E402
from app.config import LOG_DIR  # noqa: E402
from app.main import app  # noqa: E402
from app.nlp.cache import query_cache  # noqa: E402
from app.nlp.router import usage_tracker  # noqa: E402
from app.session_store import session_store  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True)
def clean_p4_state():
    usage_tracker.reset()
    query_cache.clear()
    yield
    session_store.clear_session("p4-session-a")
    session_store.clear_session("p4-session-b")
    chat_store.clear_session_data("p4-session-a")
    chat_store.clear_session_data("p4-session-b")


def _load_sample(name: str, session_id: str = "p4-session-a") -> str:
    resp = client.post(
        f"/api/datasets/samples/{name}",
        headers={"X-Session-ID": session_id},
    )
    assert resp.status_code == 200
    return resp.json()["dataset_id"]


def test_query_cache_hit_isolation_and_invalidation():
    ds_id = _load_sample("sales_data.csv", "p4-session-a")

    r1 = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What is the total revenue?"},
        headers={"X-Session-ID": "p4-session-a"},
    ).json()
    assert r1["cache_hit"] is False
    assert r1["rows"][0]["aggregated_value"] == 55390.0

    # Second identical request hits cache
    r2 = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What is the total revenue?"},
        headers={"X-Session-ID": "p4-session-a"},
    ).json()
    assert r2["cache_hit"] is True

    usage = client.get("/api/datasets/nlp/usage").json()
    assert usage["cache_hits"] == 1
    assert usage["cache_misses"] == 1

    # Deleting dataset invalidates cache and removes dataset
    client.delete(f"/api/datasets/{ds_id}", headers={"X-Session-ID": "p4-session-a"})
    ds_b = _load_sample("sales_data.csv", "p4-session-b")
    r_b = client.post(
        f"/api/datasets/{ds_b}/query",
        json={"question": "What is the total revenue?"},
        headers={"X-Session-ID": "p4-session-b"},
    ).json()
    assert r_b["cache_hit"] is False


def test_multi_file_join_builder():
    customers_csv = b"customer_id,customer_name,tier\nC1,Acme,Gold\nC2,Beta,Silver\n"
    orders_csv = b"order_id,customer_id,amount\nO1,C1,500\nO2,C1,300\nO3,C2,200\n"

    up = client.post(
        "/api/datasets/upload",
        files=[
            ("files", ("customers.csv", customers_csv, "text/csv")),
            ("files", ("orders.csv", orders_csv, "text/csv")),
        ],
        headers={"X-Session-ID": "p4-session-a"},
    )
    assert up.status_code == 200
    c_id = up.json()["uploaded"][0]["dataset_id"]
    o_id = up.json()["uploaded"][1]["dataset_id"]

    joined = client.post(
        "/api/datasets/join",
        json={
            "left_dataset_id": o_id,
            "right_dataset_id": c_id,
            "left_column": "customer_id",
            "right_column": "customer_id",
            "join_type": "inner",
        },
        headers={"X-Session-ID": "p4-session-a"},
    )
    assert joined.status_code == 200
    body = joined.json()
    assert body["stats"]["joined_rows"] == 3
    assert len(body["warnings"]) >= 1  # duplicate customer_id in orders.csv warned


def test_non_destructive_cleaning_and_html_export():
    ds_id = _load_sample("sales_data.csv", "p4-session-a")

    prev = client.post(
        f"/api/datasets/{ds_id}/clean",
        json={"drop_duplicates": True, "trim_whitespace": True, "fillna_numeric": "median", "preview_only": True},
        headers={"X-Session-ID": "p4-session-a"},
    ).json()
    assert prev["preview_only"] is True
    assert prev["summary"]["original_rows"] == 15
    assert prev["summary"]["cleaned_rows"] == 14
    assert prev["summary"]["cleaned_missing"] == 0

    applied = client.post(
        f"/api/datasets/{ds_id}/clean",
        json={"drop_duplicates": True, "trim_whitespace": True, "fillna_numeric": "median", "preview_only": False},
        headers={"X-Session-ID": "p4-session-a"},
    ).json()
    assert applied["dataset"]["row_count"] == 14

    # Original dataset still has 15 rows!
    orig = client.get(f"/api/datasets/{ds_id}/profile", headers={"X-Session-ID": "p4-session-a"}).json()
    assert orig["row_count"] == 15

    # HTML report export
    rep = client.get(f"/api/datasets/{ds_id}/report", headers={"X-Session-ID": "p4-session-a"})
    assert rep.status_code == 200
    assert "Queryon Analytical Report" in rep.text
    assert "sales_data.csv" in rep.text


def test_correlation_pins_selected_scope_and_logging():
    ds_id = _load_sample("sales_data.csv", "p4-session-a")

    corr = client.get(f"/api/datasets/{ds_id}/correlation", headers={"X-Session-ID": "p4-session-a"}).json()
    assert len(corr["pairs"]) >= 1
    assert "causation" in corr["note"].lower()

    # Selected-row scope: rows 1 (revenue=1200) and 2 (revenue=450) -> sum = 1650
    scoped = client.post(
        f"/api/datasets/{ds_id}/query",
        json={
            "question": "What is the total revenue?",
            "scope": "selected",
            "selected_row_indices": [1, 2],
        },
        headers={"X-Session-ID": "p4-session-a"},
    ).json()
    assert scoped["rows"][0]["aggregated_value"] == 1650.0
    assert "selected" in scoped["scope"]

    # Pin item
    pin = client.post(
        "/api/pins",
        json={"dataset_id": ds_id, "title": "Top Region", "item_type": "answer", "payload": {"answer": "North"}},
        headers={"X-Session-ID": "p4-session-a"},
    ).json()
    assert len(client.get("/api/pins", headers={"X-Session-ID": "p4-session-a"}).json()) == 1
    assert client.get("/api/pins", headers={"X-Session-ID": "p4-session-b"}).json() == []
    client.delete(f"/api/pins/{pin['pin_id']}", headers={"X-Session-ID": "p4-session-a"})

    # Log file exists
    assert (LOG_DIR / "queryon.log").exists()


def test_expanded_30_question_nlp_evaluation_benchmark():
    sales_id = _load_sample("sales_data.csv", "p4-session-a")
    stu_id = _load_sample("student_performance.csv", "p4-session-a")
    health_id = _load_sample("healthcare_visits.csv", "p4-session-a")

    cases = [
        (sales_id, "Which region generated the highest revenue?", "deterministic"),
        (sales_id, "What are the top five customers by revenue?", "deterministic"),
        (sales_id, "Show monthly sales trends", "deterministic"),
        (sales_id, "What is the total revenue?", "deterministic"),
        (sales_id, "What is the total revnue?", "deterministic"),
        (sales_id, "What is the average profit?", "deterministic"),
        (sales_id, "What is the median revenue?", "deterministic"),
        (sales_id, "How many records are there?", "deterministic"),
        (sales_id, "How many unique customers are there?", "deterministic"),
        (sales_id, "Show revenue by region", "deterministic"),
        (sales_id, "Show profit by product as a bar chart", "deterministic"),
        (sales_id, "What is the total revenue for region North?", "deterministic"),
        (sales_id, "Which region has the lowest profit?", "deterministic"),
        (sales_id, "Summarize this dataset", "deterministic"),
        (sales_id, "Find missing values", "deterministic"),
        (sales_id, "Find duplicate rows", "deterministic"),
        (sales_id, "Detect anomalies in the dataset", "deterministic"),
        (sales_id, "Run dataset health check", "deterministic"),
        (sales_id, "Why is Mouse underperforming?", "deterministic"),
        (sales_id, "Which products are underperforming?", "clarification"),
        (stu_id, "Show average marks by subject", "deterministic"),
        (stu_id, "Which student_name has the highest marks?", "deterministic"),
        (stu_id, "What is the minimum attendance_pct?", "deterministic"),
        (stu_id, "How many records are there?", "deterministic"),
        (stu_id, "Find missing values", "deterministic"),
        (stu_id, "Detect anomalies in the dataset", "deterministic"),
        (health_id, "Show total bill_amount by department", "deterministic"),
        (health_id, "What is the median wait time?", "deterministic"),
        (health_id, "Show monthly bill_amount trend", "deterministic"),
        (health_id, "Detect anomalies in the dataset", "deterministic"),
    ]

    assert len(cases) == 30
    for ds_id, question, expected_route in cases:
        resp = client.post(
            f"/api/datasets/{ds_id}/query",
            json={"question": question, "mode": "smart"},
            headers={"X-Session-ID": "p4-session-a"},
        )
        assert resp.status_code == 200
        assert resp.json()["route"] == expected_route, f"Failed on: {question}"
        assert resp.json()["llm_called"] is False
