"""Tests for Dataset Intelligence Profile, broad intents, chart context, and 1-chat-per-dataset."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.chat_store import chat_store  # noqa: E402
from app.main import app  # noqa: E402
from app.nlp.cache import query_cache  # noqa: E402
from app.nlp.router import usage_tracker  # noqa: E402
from app.services.intelligence import intelligence_cache  # noqa: E402
from app.session_store import session_store  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True)
def clean_p5_state():
    usage_tracker.reset()
    query_cache.clear()
    intelligence_cache.clear()
    yield
    session_store.clear_session("p5-sess")
    chat_store.clear_session_data("p5-sess")


def _load_sales() -> str:
    r = client.post("/api/datasets/samples/sales_data.csv", headers={"X-Session-ID": "p5-sess"})
    assert r.status_code == 200
    return r.json()["dataset_id"]


def test_descriptive_questions_never_trigger_false_clarification():
    ds_id = _load_sales()

    for q in (
        "What is this report about?",
        "Explain this dataset",
        "What can I learn from this data?",
        "Summarize this report",
        "Which metrics are important?",
    ):
        resp = client.post(
            f"/api/datasets/{ds_id}/query",
            json={"question": q},
            headers={"X-Session-ID": "p5-sess"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["route"] == "deterministic", f"Unexpected route for '{q}': {body}"
        assert body["route"] != "clarification"


def test_dataset_intelligence_profile_caching_and_invalidation():
    ds_id = _load_sales()
    intel = client.get(
        f"/api/datasets/{ds_id}/intelligence", headers={"X-Session-ID": "p5-sess"}
    )
    assert intel.status_code == 200
    body = intel.json()
    assert body["status"] == "ready"
    assert body["row_count"] == 15
    assert "sales_data.csv" in body["dataset_overview"]
    assert len(body["suggested_questions"]) >= 3

    # Deleting dataset invalidates intelligence cache
    client.delete(f"/api/datasets/{ds_id}", headers={"X-Session-ID": "p5-sess"})
    assert intelligence_cache.get("p5-sess", ds_id, 1) is None


def test_dataset_specific_conversations_by_dataset_id():
    csv_bytes = b"product,revenue\nLaptop,1200\nMouse,100\n"
    up1 = client.post(
        "/api/datasets/upload",
        files={"files": ("report.csv", csv_bytes, "text/csv")},
        headers={"X-Session-ID": "p5-sess"},
    ).json()["uploaded"][0]
    up2 = client.post(
        "/api/datasets/upload",
        files={"files": ("report.csv", b"subject,marks\nMath,95\n", "text/csv")},
        headers={"X-Session-ID": "p5-sess"},
    ).json()["uploaded"][0]

    assert up1["dataset_id"] != up2["dataset_id"]

    # Ask question on first report.csv
    client.post(
        f"/api/datasets/{up1['dataset_id']}/query",
        json={"question": "What is the total revenue?"},
        headers={"X-Session-ID": "p5-sess"},
    )

    conv1 = client.get(
        f"/api/datasets/{up1['dataset_id']}/conversation",
        headers={"X-Session-ID": "p5-sess"},
    ).json()
    conv2 = client.get(
        f"/api/datasets/{up2['dataset_id']}/conversation",
        headers={"X-Session-ID": "p5-sess"},
    ).json()

    assert len(conv1["messages"]) == 2
    assert len(conv2["messages"]) == 0  # Same filename, different dataset_id -> isolated!

    # Clear conversation 1
    cleared = client.delete(
        f"/api/datasets/{up1['dataset_id']}/conversation",
        headers={"X-Session-ID": "p5-sess"},
    ).json()
    assert len(cleared["messages"]) == 0


def test_chart_aware_assistant_and_conceptual_guidance():
    ds_id = _load_sales()

    # Without chart context -> polite clarification
    no_chart = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "Explain this chart"},
        headers={"X-Session-ID": "p5-sess"},
    ).json()
    assert no_chart["route"] == "clarification"

    # With active chart context -> explains actual plotted values
    with_chart = client.post(
        f"/api/datasets/{ds_id}/query",
        json={
            "question": "Explain this chart",
            "chart_context": {
                "chart_type": "bar",
                "x_column": "region",
                "y_column": "revenue",
                "aggregation": "sum",
                "data": [{"x": "North", "y": 47100}, {"x": "West", "y": 4200}],
            },
        },
        headers={"X-Session-ID": "p5-sess"},
    ).json()
    assert with_chart["route"] == "deterministic"
    assert "North" in with_chart["answer"]
    assert "47,100" in with_chart["answer"]

    # Conceptual & out-of-scope
    iqr_q = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What is IQR?"},
        headers={"X-Session-ID": "p5-sess"},
    ).json()
    assert "Interquartile Range" in iqr_q["answer"]

    oos = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What is the weather in Paris?"},
        headers={"X-Session-ID": "p5-sess"},
    ).json()
    assert oos["route"] == "unsupported"
    assert "sales_data.csv" in oos["answer"]


def test_derived_transaction_value_and_bike_discrete_grouping():
    # Simulated retail schema without Revenue column (Quantity * UnitPrice)
    retail_csv = (
        b"InvoiceNo,Description,Quantity,UnitPrice,Country,InvoiceDate\n"
        b"536365,Mug,10,2.5,United Kingdom,2010-12-01 08:26:00\n"
        b"536366,Lamp,4,15.0,France,2010-12-01 09:00:00\n"
        b"C536367,Mug,-2,2.5,United Kingdom,2011-01-05 10:00:00\n"
    )
    up = client.post(
        "/api/datasets/upload",
        files={"files": ("retail.csv", retail_csv, "text/csv")},
        headers={"X-Session-ID": "p5-sess"},
    ).json()["uploaded"][0]

    res = client.post(
        f"/api/datasets/{up['dataset_id']}/query",
        json={"question": "Which country has the highest transaction value?"},
        headers={"X-Session-ID": "p5-sess"},
    ).json()
    assert res["route"] == "deterministic"
    assert res["rows"][0]["Country"] == "France"
    assert res["rows"][0]["aggregated_value"] == 60.0
    assert '"Quantity" * "UnitPrice"' in res["sql"]


def test_categorical_only_dataset_intelligence_and_count_queries():
    cat_csv = (
        b"team_id,track,city,status\n"
        b"T01,AI,Bangalore,Submitted\n"
        b"T02,AI,Mumbai,Submitted\n"
        b"T03,FinTech,Bangalore,Draft\n"
        b"T04,AI,Delhi,Submitted\n"
    )
    up = client.post(
        "/api/datasets/upload",
        files={"files": ("hackathon_input.csv", cat_csv, "text/csv")},
        headers={"X-Session-ID": "p5-cat-sess"},
    ).json()["uploaded"][0]
    ds_id = up["dataset_id"]

    suggs = client.get(f"/api/datasets/{ds_id}/suggestions", headers={"X-Session-ID": "p5-cat-sess"}).json()
    assert len(suggs) >= 5
    assert "What is this dataset about?" in suggs

    q_count = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "Show record counts by track"},
        headers={"X-Session-ID": "p5-cat-sess"},
    ).json()
    assert q_count["route"] == "deterministic"
    assert q_count["rows"][0]["track"] == "AI"
    assert q_count["rows"][0]["aggregated_value"] == 3

    q_cols = client.post(
        f"/api/datasets/{ds_id}/query",
        json={"question": "What columns are in this dataset?"},
        headers={"X-Session-ID": "p5-cat-sess"},
    ).json()
    assert q_cols["route"] == "deterministic"
    assert len(q_cols["rows"]) == 4
