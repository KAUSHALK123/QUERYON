"""Audit 4: Performance scaling (100 to 99,999 rows), cache speedups, and concurrency."""

from concurrent.futures import ThreadPoolExecutor
import io
import json
from pathlib import Path
import statistics
import sys
import time

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[3]
AUDIT = ROOT / "production_audit"
PREP = AUDIT / "datasets" / "prepared"
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402


def make_csv_bytes(n_rows: int) -> bytes:
    buf = io.StringIO()
    buf.write("order_date,region,product,revenue,units\n")
    regions = ("North", "South", "East", "West")
    prods = ("Laptop", "Phone", "Tablet", "Monitor")
    for i in range(n_rows):
        buf.write(f"2025-0{(i % 9) + 1}-{(i % 28) + 1:02d},{regions[i % 4]},{prods[i % 4]},{(i % 500) + 10}.5,{(i % 10) + 1}\n")
    return buf.getvalue().encode("utf-8")


def run() -> dict:
    client = TestClient(app)
    report: dict = {"scaling": [], "cache_test": {}, "concurrency": {}}

    for n_rows in (100, 1000, 10000, 50000, 99999):
        hdr = {"X-Session-ID": f"perf-scale-{n_rows}"}
        raw = make_csv_bytes(n_rows)
        t0 = time.perf_counter()
        up = client.post("/api/datasets/upload", headers=hdr, files={"files": (f"scale_{n_rows}.csv", raw, "text/csv")})
        up_ms = round((time.perf_counter() - t0) * 1000, 1)
        if up.status_code != 200:
            report["scaling"].append({"rows": n_rows, "status": up.status_code, "error": up.text})
            continue
        ds_id = up.json()["uploaded"][0]["dataset_id"]

        def timed_get(url: str) -> float:
            s = time.perf_counter()
            r = client.get(url, headers=hdr)
            assert r.status_code == 200
            return round((time.perf_counter() - s) * 1000, 1)

        dash_ms = timed_get(f"/api/datasets/{ds_id}/dashboard")
        qual_ms = timed_get(f"/api/datasets/{ds_id}/quality")
        anom_ms = timed_get(f"/api/datasets/{ds_id}/anomalies")
        prev_ms = timed_get(f"/api/datasets/{ds_id}/preview?page=1&page_size=25")

        s = time.perf_counter()
        q1 = client.post(f"/api/datasets/{ds_id}/query", headers=hdr, json={"question": "What is total revenue by region?", "mode": "local"})
        assert q1.status_code == 200
        q_miss_ms = round((time.perf_counter() - s) * 1000, 1)

        s = time.perf_counter()
        q2 = client.post(f"/api/datasets/{ds_id}/query", headers=hdr, json={"question": "What is total revenue by region?", "mode": "local"})
        q_hit_ms = round((time.perf_counter() - s) * 1000, 1)

        report["scaling"].append({
            "rows": n_rows,
            "size_mb": round(len(raw) / (1024 * 1024), 2),
            "upload_ms": up_ms,
            "dashboard_ms": dash_ms,
            "quality_ms": qual_ms,
            "anomalies_ms": anom_ms,
            "preview_ms": prev_ms,
            "nl_miss_ms": q_miss_ms,
            "nl_hit_ms": q_hit_ms,
            "cache_hit": q2.json().get("cache_hit"),
        })

    # Controlled concurrency test (4 & 8 concurrent deterministic queries on 50k dataset)
    hdr_c = {"X-Session-ID": "perf-concurrency"}
    raw_50k = (PREP / "dataset_a_retail_50k.csv").read_bytes()
    ds_50k = client.post("/api/datasets/upload", headers=hdr_c, files={"files": ("retail.csv", raw_50k, "text/csv")}).json()["uploaded"][0]["dataset_id"]

    def worker(i: int) -> tuple[int, float]:
        qs = [
            "What is total Quantity?",
            "Top 5 Country by Quantity",
            "Monthly Quantity trend",
            "Unique InvoiceNo count",
        ]
        s = time.perf_counter()
        r = client.post(f"/api/datasets/{ds_50k}/query", headers=hdr_c, json={"question": qs[i % 4], "mode": "local"})
        return r.status_code, round((time.perf_counter() - s) * 1000, 1)

    for workers in (1, 4, 8):
        t0 = time.perf_counter()
        with ThreadPoolExecutor(max_workers=workers) as ex:
            res_list = list(ex.map(worker, range(workers * 2)))
        wall_ms = round((time.perf_counter() - t0) * 1000, 1)
        ok_count = sum(1 for st, _ in res_list if st == 200)
        lats = [dt for _, dt in res_list]
        report["concurrency"][f"workers_{workers}"] = {
            "requests": len(res_list),
            "ok_200": ok_count,
            "wall_ms": wall_ms,
            "avg_ms": round(statistics.mean(lats), 1),
            "max_ms": max(lats),
        }

    out = AUDIT / "results" / "04_perf_concurrency.json"
    out.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    print(f"Saved {out}")
    return report


if __name__ == "__main__":
    run()
