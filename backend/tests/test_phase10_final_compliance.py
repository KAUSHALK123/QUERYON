"""Phase 10 tests: 6 assignment example questions, codegen, multi-CSV comparison, PDF reports & 3 workflows."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from app.main import app  # noqa: E402

client = TestClient(app)


def test_six_assignment_example_questions_and_conversational_codegen():
    headers = {"X-Session-ID": "pytest-phase10-six"}
    sales_bytes = (PROJECT_ROOT / "sample_data" / "sales_data.csv").read_bytes()
    ds_id = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"files": ("sales_data.csv", sales_bytes, "text/csv")},
    ).json()["uploaded"][0]["dataset_id"]

    # Q1: Which region generated the highest revenue?
    q1 = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Which region generated the highest revenue?", "mode": "smart"},
    ).json()
    assert q1["rows"][0]["region"] == "North"
    assert "SUM" in q1["sql"]

    # Q5a: Follow-up "Generate SQL for this analysis."
    q5a = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Generate SQL for this analysis.", "mode": "local"},
    ).json()
    assert "SUM" in (q5a["sql"] or "")
    assert "region" in (q5a["sql"] or "")

    # Q5b: Follow-up "Generate Pandas code for this analysis."
    q5b = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Generate Pandas code for this analysis.", "mode": "local"},
    ).json()
    assert "groupby" in (q5b["python_code"] or "")
    assert "Equivalent Python code" in (q5b["python_code_label"] or "")

    # Standalone code request
    q_standalone = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Generate SQL for average revenue by region", "mode": "local"},
    ).json()
    assert "AVG" in (q_standalone["sql"] or "")

    # Q2: Show monthly sales trends.
    q2 = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Show monthly sales trends.", "mode": "smart"},
    ).json()
    assert q2["chart"] is not None
    assert q2["chart"]["chart_type"] == "line"
    assert len(q2["rows"]) >= 3

    # Q3: Which products are underperforming?
    q3 = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Which products are underperforming?", "mode": "smart"},
    ).json()
    assert len(q3["answer"]) > 20

    # Q4: What are the top five customers?
    q4 = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "What are the top five customers?", "mode": "smart"},
    ).json()
    assert len(q4["rows"]) == 5

    # Q6: Detect anomalies in the dataset.
    q6 = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Detect anomalies in the dataset.", "mode": "local"},
    ).json()
    assert "outlier" in q6["answer"].lower() or "anomal" in q6["answer"].lower()


def test_multicsv_comparison_join_pdf_report_and_three_workflows():
    headers = {"X-Session-ID": "pytest-phase10-multi"}
    q1_bytes = (PROJECT_ROOT / "sample_data" / "sales_q1.csv").read_bytes()
    q2_bytes = (PROJECT_ROOT / "sample_data" / "sales_q2.csv").read_bytes()
    cust_bytes = (PROJECT_ROOT / "sample_data" / "customers.csv").read_bytes()
    ord_bytes = (PROJECT_ROOT / "sample_data" / "orders.csv").read_bytes()

    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        files=[
            ("files", ("sales_q1.csv", q1_bytes, "text/csv")),
            ("files", ("sales_q2.csv", q2_bytes, "text/csv")),
            ("files", ("customers.csv", cust_bytes, "text/csv")),
            ("files", ("orders.csv", ord_bytes, "text/csv")),
        ],
    )
    assert up.status_code == 200
    uploaded = {d["filename"]: d["dataset_id"] for d in up.json()["uploaded"]}

    # 1. Side-by-side comparison
    cmp_res = client.post(
        "/api/datasets/compare",
        headers=headers,
        json={"dataset_a_id": uploaded["sales_q1.csv"], "dataset_b_id": uploaded["sales_q2.csv"]},
    )
    assert cmp_res.status_code == 200
    cj = cmp_res.json()
    assert "revenue" in cj["compatible_numeric_columns"]
    assert cj["metric_comparisons"][0]["sum_a"] == 39300.0
    assert cj["metric_comparisons"][0]["sum_b"] == 47700.0
    assert len(cj["category_chart"]) >= 4
    assert len(cj["trend_chart"]) == 6

    # 2. Validated INNER JOIN (customers + orders on customer_id)
    j_res = client.post(
        "/api/datasets/join",
        headers=headers,
        json={
            "left_dataset_id": uploaded["customers.csv"],
            "right_dataset_id": uploaded["orders.csv"],
            "left_column": "customer_id",
            "right_column": "customer_id",
            "join_type": "inner",
        },
    )
    assert j_res.status_code == 200
    assert j_res.json()["stats"]["joined_rows"] == 5

    # 3. Genuine PDF report generation (ReportLab + Matplotlib)
    pdf_resp = client.get(f"/api/datasets/{uploaded['sales_q1.csv']}/report.pdf", headers=headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF-1.")
    assert len(pdf_resp.content) > 5000

    # Conversational PDF intent
    chat_pdf = client.post(
        f"/api/datasets/{uploaded['sales_q1.csv']}/query",
        headers=headers,
        json={"question": "Generate a complete PDF report", "mode": "local"},
    ).json()
    assert chat_pdf["provenance"]["pdf_report_ready"] is True

    # 4. Three Workflow Studio cards: Analysis to Code, Multi-Dataset Intelligence, Executive Report Studio
    w_code = client.post(
        "/api/workflows/wf_analysis_to_code/run",
        headers=headers,
        json={"dataset_id": uploaded["sales_q1.csv"]},
    )
    assert w_code.status_code == 200
    assert w_code.json()["status"] == "completed"

    w_multi = client.post(
        "/api/workflows/wf_comparison/run",
        headers=headers,
        json={"dataset_id": uploaded["sales_q1.csv"], "secondary_dataset_id": uploaded["sales_q2.csv"]},
    )
    assert w_multi.status_code == 200
    assert w_multi.json()["status"] == "completed"

    w_exec = client.post(
        "/api/workflows/wf_executive/run",
        headers=headers,
        json={"dataset_id": uploaded["sales_q1.csv"]},
    )
    assert w_exec.status_code == 200
    assert w_exec.json()["report_ready"] is True
