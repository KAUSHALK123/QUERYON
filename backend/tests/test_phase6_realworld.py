"""Phase 6 reproducible validation tests against UCI Online Retail & Bike Sharing."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from app.main import app  # noqa: E402

client = TestClient(app)

RETAIL_CSV = PROJECT_ROOT / "real_world_data" / "online_retail_50k.csv"
BIKE_CSV = PROJECT_ROOT / "real_world_data" / "bike_sharing_hour.csv"


@pytest.mark.skipif(
    not RETAIL_CSV.exists(),
    reason="Real-world Online Retail CSV not downloaded locally; run scripts/prepare_real_datasets.py",
)
def test_realworld_online_retail_end_to_end():
    headers = {"X-Session-ID": "pytest-realworld-retail"}
    with open(RETAIL_CSV, "rb") as f:
        up = client.post(
            "/api/datasets/upload",
            headers=headers,
            files={"files": ("online_retail_50k.csv", f, "text/csv")},
        )
    assert up.status_code == 200
    retail_id = up.json()["uploaded"][0]["dataset_id"]

    intel = client.get(f"/api/datasets/{retail_id}/intelligence", headers=headers)
    assert intel.status_code == 200
    intel_json = intel.json()
    assert intel_json["row_count"] == 50000
    assert any(d["formula"] == "Quantity * UnitPrice" for d in intel_json["derived_metrics"])

    # Descriptive question must NOT ask for clarification
    q_desc = client.post(
        f"/api/datasets/{retail_id}/query",
        headers=headers,
        json={"question": "What is this dataset about?", "mode": "smart"},
    )
    assert q_desc.status_code == 200
    assert q_desc.json()["route"] == "deterministic"
    assert "50,000" in q_desc.json()["answer"]

    # Unique invoices
    q_inv = client.post(
        f"/api/datasets/{retail_id}/query",
        headers=headers,
        json={"question": "How many unique invoices are present?", "mode": "smart"},
    )
    assert q_inv.status_code == 200
    assert q_inv.json()["rows"][0]["aggregated_value"] == 15996

    # Top 5 countries by quantity
    q_top_c = client.post(
        f"/api/datasets/{retail_id}/query",
        headers=headers,
        json={"question": "What are the top five countries by quantity sold?", "mode": "smart"},
    )
    assert q_top_c.status_code == 200
    assert q_top_c.json()["rows"][0]["Country"] == "United Kingdom"
    assert len(q_top_c.json()["rows"]) == 5

    # Derived Quantity * UnitPrice customer value ranking
    q_cust = client.post(
        f"/api/datasets/{retail_id}/query",
        headers=headers,
        json={"question": "Which customers have the highest calculated transaction value?", "mode": "smart"},
    )
    assert q_cust.status_code == 200
    assert 'SUM("Quantity" * "UnitPrice")' in (q_cust.json()["sql"] or "")
    assert q_cust.json()["rows"][0]["CustomerID"] == 15098.0

    # Chart explanation with active chart context
    chart_res = client.post(
        f"/api/datasets/{retail_id}/chart",
        headers=headers,
        json={"chart_type": "bar", "x_column": "Country", "y_column": "Quantity", "aggregation": "sum", "limit": 5},
    )
    assert chart_res.status_code == 200
    q_chart = client.post(
        f"/api/datasets/{retail_id}/query",
        headers=headers,
        json={
            "question": "Explain the current chart.",
            "mode": "smart",
            "chart_context": {
                "chart_type": "bar",
                "x_column": "Country",
                "y_column": "Quantity",
                "aggregation": "sum",
                "data": chart_res.json()["data"],
            },
        },
    )
    assert q_chart.status_code == 200
    assert q_chart.json()["route"] == "deterministic"
    assert "United Kingdom" in q_chart.json()["answer"]


@pytest.mark.skipif(
    not BIKE_CSV.exists(),
    reason="Real-world Bike Sharing CSV not downloaded locally; run scripts/prepare_real_datasets.py",
)
def test_realworld_bike_sharing_and_contextual_memory():
    headers = {"X-Session-ID": "pytest-realworld-bike"}
    with open(BIKE_CSV, "rb") as f:
        up = client.post(
            "/api/datasets/upload",
            headers=headers,
            files={"files": ("bike_sharing_hour.csv", f, "text/csv")},
        )
    assert up.status_code == 200
    bike_id = up.json()["uploaded"][0]["dataset_id"]

    # Total rentals must sum cnt (3,292,679), NOT count rows (17,379)
    q_tot = client.post(
        f"/api/datasets/{bike_id}/query",
        headers=headers,
        json={"question": "What is the total number of rentals?", "mode": "smart"},
    )
    assert q_tot.status_code == 200
    assert q_tot.json()["rows"][0]["aggregated_value"] == 3292679

    # Discrete hour grouping
    q_hr = client.post(
        f"/api/datasets/{bike_id}/query",
        headers=headers,
        json={"question": "Which hour has the highest average rental count?", "mode": "smart"},
    )
    assert q_hr.status_code == 200
    assert q_hr.json()["rows"][0]["hr"] == 17

    # Temperature vs rentals correlation
    q_corr = client.post(
        f"/api/datasets/{bike_id}/query",
        headers=headers,
        json={"question": "What is the relationship between temperature and rentals?", "mode": "smart"},
    )
    assert q_corr.status_code == 200
    assert abs(q_corr.json()["rows"][0]["r"] - 0.405) < 0.02

    # Conceptual column explanation + out-of-scope redirect
    q_def = client.post(
        f"/api/datasets/{bike_id}/query",
        headers=headers,
        json={"question": "What does workingday mean?", "mode": "smart"},
    )
    assert q_def.status_code == 200
    assert q_def.json()["route"] == "deterministic"
    assert "working day" in q_def.json()["answer"].lower()

    q_oos = client.post(
        f"/api/datasets/{bike_id}/query",
        headers=headers,
        json={"question": "What is the capital of France?", "mode": "smart"},
    )
    assert q_oos.status_code == 200
    assert q_oos.json()["route"] == "unsupported"
