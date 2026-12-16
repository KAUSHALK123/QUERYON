"""Phase 1 unit and API integration tests."""

from pathlib import Path
import sys

from fastapi.testclient import TestClient
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
SAMPLE_DIR = PROJECT_ROOT / "sample_data"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.session_store import session_store  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True)
def clean_sessions():
    yield
    session_store.clear_session("test-session-a")
    session_store.clear_session("test-session-b")


def _upload_sample(filename: str, session_id: str = "test-session-a") -> dict:
    file_path = SAMPLE_DIR / filename
    with open(file_path, "rb") as f:
        resp = client.post(
            "/api/datasets/upload",
            files={"files": (filename, f, "text/csv")},
            headers={"X-Session-ID": session_id},
        )
    assert resp.status_code == 200, resp.text
    return resp.json()["uploaded"][0]


def test_health_check():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "phase": "1", "llm_enabled": "false"}


def test_multi_csv_upload_and_session_isolation():
    sales = _upload_sample("sales_data.csv", "test-session-a")
    students = _upload_sample("student_performance.csv", "test-session-a")

    list_a = client.get("/api/datasets", headers={"X-Session-ID": "test-session-a"})
    assert list_a.status_code == 200
    assert len(list_a.json()) == 2

    # Session B must not see Session A's datasets
    list_b = client.get("/api/datasets", headers={"X-Session-ID": "test-session-b"})
    assert list_b.status_code == 200
    assert list_b.json() == []

    forbidden = client.get(
        f"/api/datasets/{sales['dataset_id']}/profile",
        headers={"X-Session-ID": "test-session-b"},
    )
    assert forbidden.status_code == 404

    # Delete one dataset in Session A
    del_resp = client.delete(
        f"/api/datasets/{students['dataset_id']}",
        headers={"X-Session-ID": "test-session-a"},
    )
    assert del_resp.status_code == 200
    assert len(client.get("/api/datasets", headers={"X-Session-ID": "test-session-a"}).json()) == 1


@pytest.mark.parametrize(
    "filename,content",
    [
        ("notes.txt", b"a,b\n1,2\n"),
        ("empty.csv", b""),
        ("blank_header.csv", b"region,,revenue\nNorth,Laptop,100\n"),
        ("dup_header.csv", b"region,region,revenue\nNorth,South,100\n"),
        ("headers_only.csv", b"region,revenue\n"),
        ("binary.csv", b"\x00\x01\x02\x03"),
    ],
)
def test_invalid_csv_rejection(filename: str, content: bytes):
    resp = client.post(
        "/api/datasets/upload",
        files={"files": (filename, content, "text/csv")},
        headers={"X-Session-ID": "test-session-a"},
    )
    assert resp.status_code == 400
    assert "detail" in resp.json()


def test_sales_profile_dashboard_quality_and_anomalies():
    sales = _upload_sample("sales_data.csv")
    ds_id = sales["dataset_id"]

    assert sales["row_count"] == 15
    assert sales["column_count"] == 8
    assert "order_id" in sales["identifier_columns"]
    assert "order_date" in sales["datetime_columns"]
    assert "revenue" in sales["numeric_columns"]
    assert sales["duplicate_rows"] == 1
    assert sales["total_missing_cells"] == 2

    # Adaptive dashboard
    dash = client.get(f"/api/datasets/{ds_id}/dashboard", headers={"X-Session-ID": "test-session-a"}).json()
    assert len(dash["time_trends"]) == 1
    assert dash["time_trends"][0]["date_column"] == "order_date"
    total_rev_kpi = next(k for k in dash["kpis"] if k["label"] == "Total revenue")
    # 1200+450+150+1800+600+100+2400+900+300+750+1500+45000+120+120 = 55390
    assert total_rev_kpi["value"] == 55390.0

    # Data quality
    quality = client.get(f"/api/datasets/{ds_id}/quality", headers={"X-Session-ID": "test-session-a"}).json()
    issue_types = {i["issue_type"] for i in quality["issues"]}
    assert "duplicate_rows" in issue_types
    assert "missing_values" in issue_types
    assert "potential_outliers" in issue_types

    # IQR Anomalies
    anomalies = client.get(f"/api/datasets/{ds_id}/anomalies", headers={"X-Session-ID": "test-session-a"}).json()
    rev_outliers = [a for a in anomalies["anomalies"] if a["column"] == "revenue"]
    assert any(a["value"] == 45000.0 and a["direction"] == "high" for a in rev_outliers)
    skipped_cols = {s["column"] for s in anomalies["skipped_columns"]}
    assert "order_id" in skipped_cols


def test_student_and_healthcare_datasets_adaptability():
    students = _upload_sample("student_performance.csv")
    s_id = students["dataset_id"]
    assert students["datetime_columns"] == []
    assert "passed" in students["boolean_columns"]
    assert "student_id" in students["identifier_columns"]

    dash = client.get(f"/api/datasets/{s_id}/dashboard", headers={"X-Session-ID": "test-session-a"}).json()
    assert dash["time_trends"] == []  # No date column -> no fake time trend

    quality = client.get(f"/api/datasets/{s_id}/quality", headers={"X-Session-ID": "test-session-a"}).json()
    assert any(
        i["issue_type"] == "constant_column" and i["column"] == "academic_year"
        for i in quality["issues"]
    )

    anomalies = client.get(f"/api/datasets/{s_id}/anomalies", headers={"X-Session-ID": "test-session-a"}).json()
    assert any(
        a["column"] == "attendance_pct" and a["value"] == 12.0 and a["direction"] == "low"
        for a in anomalies["anomalies"]
    )

    health = _upload_sample("healthcare_visits.csv")
    h_id = health["dataset_id"]
    h_anomalies = client.get(f"/api/datasets/{h_id}/anomalies", headers={"X-Session-ID": "test-session-a"}).json()
    assert any(a["column"] == "wait_time_mins" and a["value"] == 165.0 for a in h_anomalies["anomalies"])
    assert any(a["column"] == "bill_amount" and a["value"] == 9800.0 for a in h_anomalies["anomalies"])


def test_preview_pagination_search_sort_filter():
    sales = _upload_sample("sales_data.csv")
    ds_id = sales["dataset_id"]

    resp = client.get(
        f"/api/datasets/{ds_id}/preview",
        params={"page": 1, "page_size": 5, "filter_col": "region", "filter_val": "North", "sort_by": "revenue", "sort_dir": "desc"},
        headers={"X-Session-ID": "test-session-a"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["filtered_rows"] == 4
    assert body["rows"][0]["revenue"] == 45000.0


def test_all_four_chart_types_and_validation():
    sales = _upload_sample("sales_data.csv")
    ds_id = sales["dataset_id"]

    # 1. Bar chart: SUM(revenue) by region
    bar = client.post(
        f"/api/datasets/{ds_id}/chart",
        json={"chart_type": "bar", "x_column": "region", "y_column": "revenue", "aggregation": "sum"},
        headers={"X-Session-ID": "test-session-a"},
    )
    assert bar.status_code == 200
    bar_data = {d["x"]: d["y"] for d in bar.json()["data"]}
    assert bar_data["North"] == 47100.0

    # 2. Line chart: SUM(revenue) by order_date (monthly)
    line = client.post(
        f"/api/datasets/{ds_id}/chart",
        json={"chart_type": "line", "x_column": "order_date", "y_column": "revenue", "aggregation": "sum"},
        headers={"X-Session-ID": "test-session-a"},
    )
    assert line.status_code == 200
    periods = [d["x"] for d in line.json()["data"]]
    assert periods == sorted(periods)

    # 3. Pie chart: COUNT by region
    pie = client.post(
        f"/api/datasets/{ds_id}/chart",
        json={"chart_type": "pie", "x_column": "region", "aggregation": "count"},
        headers={"X-Session-ID": "test-session-a"},
    )
    assert pie.status_code == 200
    assert len(pie.json()["data"]) == 4

    # 4. Scatter plot: revenue vs units_sold
    scatter = client.post(
        f"/api/datasets/{ds_id}/chart",
        json={"chart_type": "scatter", "x_column": "units_sold", "y_column": "revenue"},
        headers={"X-Session-ID": "test-session-a"},
    )
    assert scatter.status_code == 200
    assert scatter.json()["total_points"] == 14  # 1 row has null revenue

    # Invalid: line chart with categorical X-axis
    bad_line = client.post(
        f"/api/datasets/{ds_id}/chart",
        json={"chart_type": "line", "x_column": "region", "y_column": "revenue", "aggregation": "sum"},
        headers={"X-Session-ID": "test-session-a"},
    )
    assert bad_line.status_code == 400


def test_bundled_sample_datasets_endpoints():
    samples = client.get("/api/datasets/samples")
    assert samples.status_code == 200
    names = {s["filename"] for s in samples.json()}
    assert {"sales_data.csv", "student_performance.csv", "healthcare_visits.csv"}.issubset(names)

    loaded = client.post(
        "/api/datasets/samples/sales_data.csv",
        headers={"X-Session-ID": "test-session-a"},
    )
    assert loaded.status_code == 200
    assert loaded.json()["filename"] == "sales_data.csv"

    missing = client.post(
        "/api/datasets/samples/nonexistent.csv",
        headers={"X-Session-ID": "test-session-a"},
    )
    assert missing.status_code == 404
