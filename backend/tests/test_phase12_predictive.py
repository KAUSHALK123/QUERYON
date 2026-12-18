import io
import uuid
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _new_sess() -> str:
    return f"sess_p12_{uuid.uuid4().hex[:8]}"


def _upload_monthly_sales(session_id: str) -> str:
    rows = [
        "order_date,product,revenue,cost",
        "2025-01-10,Laptop,1000,600",
        "2025-01-20,Phone,500,300",
        "2025-02-10,Laptop,1200,700",
        "2025-02-20,Phone,550,320",
        "2025-03-10,Laptop,1400,800",
        "2025-03-20,Phone,600,350",
        "2025-04-10,Laptop,1600,900",
        "2025-04-20,Phone,650,380",
        "2025-05-10,Laptop,1800,1000",
        "2025-05-20,Phone,700,400",
        "2025-06-10,Laptop,2000,1100",
        "2025-06-20,Phone,750,420",
        "2025-07-10,Laptop,2200,1200",
        "2025-07-20,Phone,800,450",
        "2025-08-10,Laptop,2400,1300",
        "2025-08-20,Phone,850,480",
    ]
    csv_text = "\n".join(rows) + "\n"
    res = client.post(
        "/api/datasets/upload",
        headers={"X-Session-ID": session_id},
        files={"files": ("monthly_sales.csv", io.BytesIO(csv_text.encode("utf-8")), "text/csv")},
    )
    assert res.status_code == 200, res.text
    return res.json()["uploaded"][0]["dataset_id"]


@pytest.mark.parametrize("method", ["linear_regression", "moving_average", "exponential_smoothing"])
def test_forecast_methods_chronological_evaluation(method: str):
    sess = _new_sess()
    ds_id = _upload_monthly_sales(sess)
    res = client.post(
        f"/api/datasets/{ds_id}/forecast",
        headers={"X-Session-ID": sess},
        json={
            "date_column": "order_date",
            "target_column": "revenue",
            "granularity": "monthly",
            "horizon": 3,
            "method": method,
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["periods_used"] == 8
    assert body["train_periods"] + body["test_periods"] == 8
    assert len(body["forecast"]) == 3
    assert body["metrics"]["mae"] >= 0
    assert body["metrics"]["rmse"] >= 0
    assert body["metrics"]["baseline_rmse"] >= 0


def test_forecast_insufficient_history_rejected():
    sess = _new_sess()
    csv_text = "order_date,revenue\n2025-01-01,100\n2025-02-01,200\n2025-03-01,300\n"
    up = client.post(
        "/api/datasets/upload",
        headers={"X-Session-ID": sess},
        files={"files": ("short.csv", io.BytesIO(csv_text.encode("utf-8")), "text/csv")},
    ).json()
    ds_id = up["uploaded"][0]["dataset_id"]
    res = client.post(
        f"/api/datasets/{ds_id}/forecast",
        headers={"X-Session-ID": sess},
        json={"date_column": "order_date", "target_column": "revenue", "granularity": "monthly", "horizon": 3},
    )
    assert res.status_code == 400
    assert "Insufficient historical data" in res.json()["detail"]


def test_what_if_with_and_without_cost_and_growth_opportunities():
    sess = _new_sess()
    ds_id = _upload_monthly_sales(sess)
    wi = client.post(
        f"/api/datasets/{ds_id}/what-if",
        headers={"X-Session-ID": sess},
        json={"target_column": "revenue", "cost_column": "cost", "volume_change_pct": 20.0},
    )
    assert wi.status_code == 200, wi.text
    wdata = wi.json()
    assert wdata["profit_available"] is True
    assert wdata["revenue_diff_pct"] == 20.0

    # Dataset without cost/profit/margin must not invent profit
    csv_no_cost = "item,revenue\nA,100\nB,200\n"
    ds2 = client.post(
        "/api/datasets/upload",
        headers={"X-Session-ID": sess},
        files={"files": ("nocost.csv", io.BytesIO(csv_no_cost.encode("utf-8")), "text/csv")},
    ).json()["uploaded"][0]["dataset_id"]
    wi2 = client.post(
        f"/api/datasets/{ds2}/what-if",
        headers={"X-Session-ID": sess},
        json={"target_column": "revenue", "volume_change_pct": 10.0},
    ).json()
    assert wi2["profit_available"] is False
    assert wi2["simulated_profit"] is None

    go = client.post(
        f"/api/datasets/{ds_id}/growth-opportunities",
        headers={"X-Session-ID": sess},
        json={"category_column": "product", "target_column": "revenue", "date_column": "order_date"},
    )
    assert go.status_code == 200, go.text
    assert len(go.json()["rankings"]) == 2
    assert go.json()["rankings"][0]["category"] == "Laptop"


def test_predictive_chat_workflows_and_pdf():
    sess = _new_sess()
    ds_id = _upload_monthly_sales(sess)
    q_fc = client.post(
        f"/api/datasets/{ds_id}/query",
        headers={"X-Session-ID": sess},
        json={"question": "Predict revenue for the next 3 months", "mode": "local"},
    )
    assert q_fc.status_code == 200, q_fc.text
    assert q_fc.json()["route"] == "deterministic"
    assert q_fc.json()["chart"] is not None
    fc_payload = q_fc.json()["provenance"]["predictive"]

    q_wi = client.post(
        f"/api/datasets/{ds_id}/query",
        headers={"X-Session-ID": sess},
        json={"question": "What could happen if product sales increase by 20%?", "mode": "local"},
    )
    assert q_wi.status_code == 200
    assert "20.0%" in q_wi.json()["answer"]

    q_go = client.post(
        f"/api/datasets/{ds_id}/query",
        headers={"X-Session-ID": sess},
        json={"question": "Which product has the highest expected growth?", "mode": "local"},
    )
    assert q_go.status_code == 200
    assert "Laptop" in q_go.json()["answer"]

    for wf_id in ("wf_predictive_intelligence", "wf_growth_opportunity", "wf_what_if_simulator", "wf_business_risk"):
        wf_res = client.post(
            f"/api/workflows/{wf_id}/run",
            headers={"X-Session-ID": sess},
            json={"dataset_id": ds_id},
        )
        assert wf_res.status_code == 200, wf_res.text
        assert wf_res.json()["status"] == "completed", (wf_id, wf_res.json())

    pdf_res = client.post(
        f"/api/datasets/{ds_id}/report.pdf",
        headers={"X-Session-ID": sess},
        json={"include_charts": False, "predictive_result": fc_payload},
    )
    assert pdf_res.status_code == 200
    assert pdf_res.content[:5] == b"%PDF-"
