"""Independent validation of Multi-Chart, Chart Comparison, and PDF Export on real-world datasets."""

import os
from pathlib import Path
import pandas as pd
from fastapi.testclient import TestClient

os.environ["AUTH_REQUIRED"] = "false"
os.environ.pop("SUPABASE_URL", None)
os.environ.pop("SUPABASE_JWT_SECRET", None)

from app.main import app  # noqa: E402

os.environ["AUTH_REQUIRED"] = "false"
os.environ.pop("SUPABASE_URL", None)
os.environ.pop("SUPABASE_JWT_SECRET", None)

ROOT = Path(__file__).resolve().parents[2]
PREPARED = ROOT / "production_audit" / "datasets" / "prepared"
OUT_DIR = Path(__file__).resolve().parent / "output"
OUT_DIR.mkdir(parents=True, exist_ok=True)

client = TestClient(app)
SESSION = "audit_multichart_p11"


def validate_retail():
    path = PREPARED / "dataset_a_retail_50k.csv"
    df = pd.read_csv(path, encoding="latin1")
    with open(path, "rb") as f:
        up = client.post(
            "/api/datasets/upload",
            headers={"X-Session-ID": SESSION},
            files={"files": (path.name, f, "text/csv")},
        )
    assert up.status_code == 200, up.text
    ds_id = up.json()["uploaded"][0]["dataset_id"]

    # Two independent charts: Country -> Quantity (sum) and Country -> UnitPrice (sum)
    c1 = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers={"X-Session-ID": SESSION},
        json={"chart_type": "bar", "x_column": "Country", "y_column": "Quantity", "aggregation": "sum"},
    ).json()
    c2 = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers={"X-Session-ID": SESSION},
        json={"chart_type": "pie", "x_column": "Country", "y_column": "UnitPrice", "aggregation": "sum"},
    ).json()

    # Verify top country against Pandas
    pd_top = df.groupby("Country")["Quantity"].sum().sort_values(ascending=False).iloc[0]
    api_top = max(p["y"] for p in c1["data"])
    assert abs(float(pd_top) - float(api_top)) < 1e-2, f"Mismatch: {pd_top} vs {api_top}"

    cmp = client.post(
        "/api/datasets/compare-charts",
        headers={"X-Session-ID": SESSION},
        json={"charts": [c1, c2]},
    ).json()
    assert cmp["compatible"] is True

    pdf = client.post(
        f"/api/datasets/{ds_id}/report.pdf",
        headers={"X-Session-ID": SESSION},
        json={"include_charts": True, "charts": [c1, c2], "comparison_result": cmp},
    )
    assert pdf.status_code == 200 and pdf.content[:5] == b"%PDF-"
    (OUT_DIR / "retail_multichart_report.pdf").write_bytes(pdf.content)
    print(f"[PASS] Retail 50k: top_qty={api_top}, pdf_bytes={len(pdf.content)}")


def validate_bike():
    path = PREPARED / "dataset_b_bike_hour.csv"
    df = pd.read_csv(path)
    with open(path, "rb") as f:
        up = client.post(
            "/api/datasets/upload",
            headers={"X-Session-ID": SESSION},
            files={"files": (path.name, f, "text/csv")},
        )
    assert up.status_code == 200, up.text
    ds_id = up.json()["uploaded"][0]["dataset_id"]

    c_casual = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers={"X-Session-ID": SESSION},
        json={"chart_type": "bar", "x_column": "season", "y_column": "casual", "aggregation": "sum"},
    ).json()
    c_reg = client.post(
        f"/api/datasets/{ds_id}/chart",
        headers={"X-Session-ID": SESSION},
        json={"chart_type": "bar", "x_column": "season", "y_column": "registered", "aggregation": "sum"},
    ).json()

    pd_casual = float(df["casual"].sum())
    api_casual = sum(float(p["y"]) for p in c_casual["data"])
    assert abs(pd_casual - api_casual) < 1e-2

    cmp = client.post(
        "/api/datasets/compare-charts",
        headers={"X-Session-ID": SESSION},
        json={"charts": [c_casual, c_reg]},
    ).json()
    assert cmp["compatible"] is True

    pdf_stats = client.post(
        f"/api/datasets/{ds_id}/report.pdf",
        headers={"X-Session-ID": SESSION},
        json={"include_charts": False},
    )
    assert pdf_stats.status_code == 200 and pdf_stats.content[:5] == b"%PDF-"
    (OUT_DIR / "bike_stats_only_report.pdf").write_bytes(pdf_stats.content)
    print(f"[PASS] Bike 17.4k: casual_sum={api_casual}, stats_only_pdf_bytes={len(pdf_stats.content)}")


def validate_energy_wide():
    path = PREPARED / "dataset_e_energy_wide.csv"
    with open(path, "rb") as f:
        up = client.post(
            "/api/datasets/upload",
            headers={"X-Session-ID": SESSION},
            files={"files": (path.name, f, "text/csv")},
        )
    assert up.status_code == 200, up.text
    ds_id = up.json()["uploaded"][0]["dataset_id"]

    q = client.post(
        f"/api/datasets/{ds_id}/query",
        headers={"X-Session-ID": SESSION},
        json={"question": "Generate three charts explaining this dataset", "mode": "local"},
    ).json()
    assert len(q["charts"]) >= 2, f"Expected multi-chart response, got {len(q.get('charts', []))}"
    print(f"[PASS] Energy Wide: multi-chart NL query generated {len(q['charts'])} charts")


if __name__ == "__main__":
    validate_retail()
    validate_bike()
    validate_energy_wide()
    print("ALL INDEPENDENT MULTI-CHART & PDF VALIDATIONS PASSED.")
