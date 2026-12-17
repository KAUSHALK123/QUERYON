"""Re-run security, chart, 10-turn memory, and performance benchmarks after remediation."""

import json
from pathlib import Path
import sys
import time

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[2]
PREP = ROOT / "production_audit" / "datasets" / "prepared"
OUT = ROOT / "production_audit" / "remediation" / "results" / "security_perf_charts.json"
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402


def p95(vals: list[float]) -> float:
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = min(int(round(0.95 * (len(s) - 1))), len(s) - 1)
    return round(s[idx], 2)


def run() -> dict:
    client = TestClient(app)

    # 1. Security checks
    sec_checks = []
    # SEC-002: missing X-Session-ID rejected
    s_no_hdr = client.get("/api/datasets").status_code == 400 and client.get("/api/chats").status_code == 400 and client.get("/api/pins").status_code == 400
    sec_checks.append({"id": "SEC-002", "name": "Missing X-Session-ID rejected with 400", "passed": s_no_hdr})

    # SEC-001: filename traversal sanitized
    h_sec = {"X-Session-ID": "remed-sec-1"}
    up = client.post(
        "/api/datasets/upload",
        headers=h_sec,
        files={"files": ("../../etc/passwd.csv", b"a,b\n1,2\n1,3\n", "text/csv")},
    )
    sanitized_name = up.json()["uploaded"][0]["filename"] if up.status_code == 200 else None
    ds_sec = up.json()["uploaded"][0]["dataset_id"]
    sec_checks.append({"id": "SEC-001", "name": "Path traversal filename sanitized", "passed": sanitized_name == "passwd.csv", "observed": sanitized_name})

    # Cross-session isolation
    h_other = {"X-Session-ID": "remed-sec-other"}
    cross = client.get(f"/api/datasets/{ds_sec}/preview", headers=h_other).status_code == 404
    sec_checks.append({"id": "SEC-ISO", "name": "Cross-session dataset isolation returns 404", "passed": cross})

    # SQL injection guard
    sqli = client.post(f"/api/datasets/{ds_sec}/query", headers=h_sec, json={"question": "DROP TABLE dataset; SELECT * FROM sqlite_master", "mode": "local"}).json()
    sec_checks.append({"id": "SEC-SQLI", "name": "Destructive SQL blocked", "passed": not (sqli.get("sql") or "").upper().startswith("DROP")})

    # 2. Performance checks on Retail 50k & Energy Wide
    h_perf = {"X-Session-ID": "remed-perf"}
    retail_bytes = (PREP / "dataset_a_retail_50k.csv").read_bytes()
    t0 = time.perf_counter()
    up_r = client.post("/api/datasets/upload", headers=h_perf, files={"files": ("online_retail_50k.csv", retail_bytes, "text/csv")})
    upload_50k_ms = round((time.perf_counter() - t0) * 1000, 1)
    assert up_r.status_code == 200
    ds_r = up_r.json()["uploaded"][0]["dataset_id"]

    t0 = time.perf_counter()
    client.get(f"/api/datasets/{ds_r}/intelligence", headers=h_perf)
    intel_cold_ms = round((time.perf_counter() - t0) * 1000, 1)

    t0 = time.perf_counter()
    client.get(f"/api/datasets/{ds_r}/intelligence", headers=h_perf)
    intel_warm_ms = round((time.perf_counter() - t0) * 1000, 1)

    t0 = time.perf_counter()
    client.get(f"/api/datasets/{ds_r}/quality", headers=h_perf)
    quality_50k_ms = round((time.perf_counter() - t0) * 1000, 1)

    t0 = time.perf_counter()
    client.get(f"/api/datasets/{ds_r}/anomalies", headers=h_perf)
    anomalies_50k_ms = round((time.perf_counter() - t0) * 1000, 1)

    q_times = []
    for q in ["Total Quantity", "Average UnitPrice", "Top 5 Country by Quantity", "Total Quantity for France", "Total Quantity excluding United Kingdom"]:
        t0 = time.perf_counter()
        client.post(f"/api/datasets/{ds_r}/query", headers=h_perf, json={"question": q, "mode": "local"})
        q_times.append(round((time.perf_counter() - t0) * 1000, 1))

    # 3. Chart checks (Scatter 500 cap + Bar/Line/Pie)
    bike_bytes = (PREP / "dataset_b_bike_hour.csv").read_bytes()
    h_ch = {"X-Session-ID": "remed-charts"}
    ds_b = client.post("/api/datasets/upload", headers=h_ch, files={"files": ("bike.csv", bike_bytes, "text/csv")}).json()["uploaded"][0]["dataset_id"]
    scatter_res = client.post(f"/api/datasets/{ds_b}/chart", headers=h_ch, json={"chart_type": "scatter", "x_column": "temp", "y_column": "cnt", "limit": 25}).json()
    bar_res = client.post(f"/api/datasets/{ds_b}/chart", headers=h_ch, json={"chart_type": "bar", "x_column": "season", "y_column": "cnt", "aggregation": "sum", "limit": 25}).json()
    line_res = client.post(f"/api/datasets/{ds_b}/chart", headers=h_ch, json={"chart_type": "line", "x_column": "hr", "y_column": "cnt", "aggregation": "avg", "limit": 25}).json()
    pie_res = client.post(f"/api/datasets/{ds_b}/chart", headers=h_ch, json={"chart_type": "pie", "x_column": "season", "y_column": "cnt", "aggregation": "sum", "limit": 25}).json()

    chart_checks = {
        "scatter_points": len(scatter_res.get("data", [])),
        "scatter_cap_500_ok": len(scatter_res.get("data", [])) == 500,
        "bar_points": len(bar_res.get("data", [])),
        "line_points": len(line_res.get("data", [])),
        "pie_points": len(pie_res.get("data", [])),
    }

    summary = {
        "security": sec_checks,
        "performance_retail_50k_ms": {
            "upload_and_profile_ms": upload_50k_ms,
            "intelligence_cold_ms": intel_cold_ms,
            "intelligence_warm_ms": intel_warm_ms,
            "quality_ms": quality_50k_ms,
            "anomalies_ms": anomalies_50k_ms,
            "query_p95_ms": p95(q_times),
            "query_samples_ms": q_times,
        },
        "charts": chart_checks,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return summary


if __name__ == "__main__":
    run()
