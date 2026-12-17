"""Phase 7 regression tests verifying security, data integrity, NLP, chart, and context fixes."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from app.main import app  # noqa: E402

client = TestClient(app)


def test_sec002_missing_session_id_returns_400():
    assert client.get("/api/datasets").status_code == 400
    assert client.get("/api/chats").status_code == 400
    assert client.get("/api/pins").status_code == 400


def test_sec001_filename_sanitization_and_bug001_leading_zero_and_currency():
    headers = {"X-Session-ID": "pytest-sec001-bug001"}
    csv_bytes = (
        "zip_code,price_text,pct_text,amount\n"
        "00123,$15.82,45%,10\n"
        "00456,$20.00,55%,20\n"
        "00789,$30.50,80%,30\n"
    ).encode("utf-8")
    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"files": ("../../evil_path/test.csv", csv_bytes, "text/csv")},
    )
    assert up.status_code == 200
    info = up.json()["uploaded"][0]
    assert info["filename"] == "test.csv"
    ds_id = info["dataset_id"]

    # Leading zeros preserved as strings
    preview = client.get(f"/api/datasets/{ds_id}/preview", headers=headers).json()
    assert preview["rows"][0]["zip_code"] == "00123"
    assert preview["rows"][1]["zip_code"] == "00456"

    # Currency / percentage string columns flagged in data quality issues
    quality = client.get(f"/api/datasets/{ds_id}/quality", headers=headers).json()
    inconsistent = [w for w in quality["issues"] if w["issue_type"] == "inconsistent_types"]
    flagged_cols = {w["column"] for w in inconsistent}
    assert "price_text" in flagged_cols
    assert "pct_text" in flagged_cols


def test_ai001_word_boundary_prevents_age_matching_average():
    headers = {"X-Session-ID": "pytest-ai001"}
    csv_bytes = (
        "age,chol,sex\n"
        "45,210,1\n"
        "55,240,0\n"
        "65,270,1\n"
    ).encode("utf-8")
    ds_id = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"files": ("heart.csv", csv_bytes, "text/csv")},
    ).json()["uploaded"][0]["dataset_id"]

    res = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "What is the average chol?", "mode": "local"},
    ).json()
    assert "AVG" in res["sql"].upper()
    assert '"chol"' in res["sql"]
    assert '"age"' not in res["sql"]
    assert round(res["rows"][0]["aggregated_value"], 2) == 240.0


def test_ai002_filters_on_discrete_numerics_and_stripped_before_metric():
    headers = {"X-Session-ID": "pytest-ai002"}
    csv_bytes = (
        "yr,hr,lights,Appliances,cnt\n"
        "0,17,0,100,50\n"
        "1,17,10,200,150\n"
        "1,17,20,300,250\n"
        "1,18,0,400,350\n"
    ).encode("utf-8")
    ds_id = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"files": ("filters.csv", csv_bytes, "text/csv")},
    ).json()["uploaded"][0]["dataset_id"]

    r1 = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Total cnt for yr = 1", "mode": "local"},
    ).json()
    assert '"yr"' in r1["sql"] and r1["rows"][0]["aggregated_value"] == 750

    r2 = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Average Appliances where lights > 0", "mode": "local"},
    ).json()
    assert '"lights"' in r2["sql"]
    assert '"Appliances"' in r2["sql"]
    assert r2["rows"][0]["aggregated_value"] == 250.0


def test_ai003_id_exclusion_unknown_compound_and_subjective_refusal():
    headers = {"X-Session-ID": "pytest-ai003"}
    csv_bytes = (
        "CustomerID,InvoiceNo,StockCode,Country,UnitPrice,Quantity\n"
        "10001,500001,85123A,United Kingdom,2.5,4\n"
        "10002,500002,85123B,France,3.0,5\n"
        "10003,500003,85123C,Germany,4.5,2\n"
    ).encode("utf-8")
    ds_id = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"files": ("retail_min.csv", csv_bytes, "text/csv")},
    ).json()["uploaded"][0]["dataset_id"]

    intel = client.get(f"/api/datasets/{ds_id}/intelligence", headers=headers).json()
    assert "CustomerID" in intel["identifier_columns"]
    assert "InvoiceNo" in intel["identifier_columns"]
    assert "StockCode" in intel["identifier_columns"]

    # Unknown compound must NOT silently match UnitPrice in local mode
    r_unk = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "What is the average bitcoin_price?", "mode": "local"},
    ).json()
    assert r_unk["sql"] is None or '"UnitPrice"' not in r_unk["sql"]

    # Subjective / causal / fraud question must NOT silently run SUM(UnitPrice) in local mode
    r_sub = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Which country has the most fraud?", "mode": "local"},
    ).json()
    assert r_sub["sql"] is None or r_sub["needs_clarification"] is True


def test_ai004_ai005_excluding_multiword_and_chart_explain_and_compare_punctuation():
    headers = {"X-Session-ID": "pytest-ai004-005"}
    csv_bytes = (
        "Country,Revenue\n"
        "United Kingdom,500\n"
        "France,300\n"
        "Germany,200\n"
    ).encode("utf-8")
    ds_id = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"files": ("sales_geo.csv", csv_bytes, "text/csv")},
    ).json()["uploaded"][0]["dataset_id"]

    # Multi-word exclusion
    r_exc = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Total Revenue excluding United Kingdom", "mode": "local"},
    ).json()
    assert r_exc["rows"][0]["aggregated_value"] == 500

    # Highest revenue by country -> then "Compare it with France." (with trailing period!)
    r_top = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Which Country generated the highest Revenue?", "mode": "local"},
    ).json()
    assert r_top["rows"][0]["Country"] == "United Kingdom"

    r_cmp = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={"question": "Compare it with France.", "mode": "local"},
    ).json()
    countries = {row["Country"] for row in r_cmp["rows"]}
    assert countries == {"United Kingdom", "France"}

    # Chart-aware question with "in this chart" and "another visualization"
    active_chart = {
        "chart_type": "bar",
        "title": "Revenue by Country",
        "x_column": "Country",
        "y_column": "Revenue",
        "aggregation": "sum",
        "data": [
            {"x": "United Kingdom", "y": 500},
            {"x": "France", "y": 300},
            {"x": "Germany", "y": 200},
        ],
    }
    r_ch1 = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={
            "question": "What is the difference between highest and lowest in this chart?",
            "mode": "local",
            "chart_context": active_chart,
        },
    ).json()
    assert "300" in r_ch1["answer"] or "United Kingdom" in r_ch1["answer"]

    r_ch2 = client.post(
        f"/api/datasets/{ds_id}/query",
        headers=headers,
        json={
            "question": "Would another visualization communicate this better?",
            "mode": "local",
            "chart_context": active_chart,
        },
    ).json()
    assert "bar" in r_ch2["answer"].lower() or "chart" in r_ch2["answer"].lower()


def test_chart001_scatter_returns_up_to_500_points():
    headers = {"X-Session-ID": "pytest-chart001"}
    rows_csv = ["x,y"] + [f"{(i % 50) + 1.1},{(i % 75) * 1.5}" for i in range(1, 301)]
    ds_id = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"files": ("scatter300.csv", "\n".join(rows_csv).encode("utf-8"), "text/csv")},
    ).json()["uploaded"][0]["dataset_id"]

    res = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers=headers,
        json={"chart_type": "scatter", "x_column": "x", "y_column": "y", "limit": 25},
    )
    assert res.status_code == 200
    assert len(res.json()["data"]) == 300
