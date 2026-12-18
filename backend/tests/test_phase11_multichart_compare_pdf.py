import io
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("AUTH_REQUIRED", "false")
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    return TestClient(app)


def _upload_sales_sample(client: TestClient, session_id: str = "sess_p11_a") -> str:
    csv_text = (
        "order_date,region,product,revenue,profit\n"
        "2025-01-10,North,Laptop,1000,250\n"
        "2025-01-15,South,Phone,500,100\n"
        "2025-02-10,North,Phone,700,150\n"
        "2025-02-20,South,Laptop,800,200\n"
        "2025-03-05,West,Tablet,400,80\n"
    )
    res = client.post(
        "/api/datasets/upload",
        headers={"X-Session-ID": session_id},
        files={"files": ("sales_p11.csv", io.BytesIO(csv_text.encode("utf-8")), "text/csv")},
    )
    assert res.status_code == 200, res.text
    return res.json()["uploaded"][0]["dataset_id"]


def test_multichart_nl_query_returns_multiple_real_charts(client: TestClient):
    ds_id = _upload_sales_sample(client)
    res = client.post(
        f"/api/datasets/{ds_id}/query",
        headers={"X-Session-ID": "sess_p11_a"},
        json={
            "question": "Create a pie chart and bar chart showing revenue by region",
            "mode": "local",
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["route"] == "deterministic"
    assert len(body["charts"]) == 2
    types = {c["chart_type"] for c in body["charts"]}
    assert types == {"pie", "bar"}
    # Verify North revenue = 1000 + 700 = 1700
    for c in body["charts"]:
        north_pts = [p["y"] for p in c["data"] if p["x"] == "North"]
        assert north_pts == [1700.0]


def test_compare_charts_compatible_and_incompatible(client: TestClient):
    ds_id = _upload_sales_sample(client)
    c1 = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers={"X-Session-ID": "sess_p11_a"},
        json={"chart_type": "bar", "x_column": "region", "y_column": "revenue", "aggregation": "sum"},
    ).json()
    c2 = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers={"X-Session-ID": "sess_p11_a"},
        json={"chart_type": "bar", "x_column": "region", "y_column": "profit", "aggregation": "sum"},
    ).json()

    cmp_ok = client.post(
        "/api/datasets/compare-charts",
        headers={"X-Session-ID": "sess_p11_a"},
        json={"charts": [c1, c2]},
    )
    assert cmp_ok.status_code == 200, cmp_ok.text
    cmp_data = cmp_ok.json()
    assert cmp_data["compatible"] is True
    assert len(cmp_data["chart_summaries"]) == 2
    north_row = next(r for r in cmp_data["overlap_rows"] if r["category"] == "North")
    assert north_row["chart_1_value"] == 1700.0
    assert north_row["chart_2_value"] == 400.0
    assert north_row["abs_diff"] == -1300.0

    # Incompatible: pie vs scatter
    c3 = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers={"X-Session-ID": "sess_p11_a"},
        json={"chart_type": "scatter", "x_column": "revenue", "y_column": "profit", "aggregation": "sum"},
    ).json()
    cmp_bad = client.post(
        "/api/datasets/compare-charts",
        headers={"X-Session-ID": "sess_p11_a"},
        json={"charts": [c1, c3]},
    )
    assert cmp_bad.status_code == 200
    assert cmp_bad.json()["compatible"] is False
    assert cmp_bad.json()["reason"]


def test_custom_multichart_and_nocharts_pdf_reports(client: TestClient):
    ds_id = _upload_sales_sample(client)
    c1 = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers={"X-Session-ID": "sess_p11_a"},
        json={"chart_type": "pie", "x_column": "region", "y_column": "revenue", "aggregation": "sum"},
    ).json()
    c2 = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers={"X-Session-ID": "sess_p11_a"},
        json={"chart_type": "scatter", "x_column": "revenue", "y_column": "profit", "aggregation": "sum"},
    ).json()

    pdf_multi = client.post(
        f"/api/datasets/{ds_id}/report.pdf",
        headers={"X-Session-ID": "sess_p11_a"},
        json={
            "title": "Multi-Chart Test Report",
            "include_charts": True,
            "charts": [c1, c2],
            "comparison_result": {
                "compatible": True,
                "summary": "Verified comparison summary.",
                "chart_summaries": [],
            },
        },
    )
    assert pdf_multi.status_code == 200
    assert pdf_multi.headers["content-type"].startswith("application/pdf")
    assert pdf_multi.content[:5] == b"%PDF-"

    pdf_stats_only = client.post(
        f"/api/datasets/{ds_id}/report.pdf",
        headers={"X-Session-ID": "sess_p11_a"},
        json={"include_charts": False},
    )
    assert pdf_stats_only.status_code == 200
    assert pdf_stats_only.content[:5] == b"%PDF-"
    assert len(pdf_multi.content) > len(pdf_stats_only.content)

    # Session isolation: different session cannot export PDF for sess_p11_a dataset
    pdf_other = client.post(
        f"/api/datasets/{ds_id}/report.pdf",
        headers={"X-Session-ID": "sess_p11_b"},
        json={"include_charts": False},
    )
    assert pdf_other.status_code in (403, 404)


def test_visual_intelligence_workflow_runs(client: TestClient):
    ds_id = _upload_sales_sample(client)
    res = client.post(
        "/api/workflows/wf_visual_intelligence/run",
        headers={"X-Session-ID": "sess_p11_a"},
        json={"dataset_id": ds_id},
    )
    assert res.status_code == 200, res.text
    run = res.json()
    assert run["status"] == "completed"
    assert len(run["charts"]) >= 2
    assert any(st["tool_name"] == "compare_charts" for st in run["trace"])
