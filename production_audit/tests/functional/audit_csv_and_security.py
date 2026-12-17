"""Audit 1: CSV parsing, profiling, bonus features, and controlled security tests."""

import json
from pathlib import Path
import sys
import time

import pandas as pd
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[3]
AUDIT = ROOT / "production_audit"
PREP = AUDIT / "datasets" / "prepared"
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402


def run() -> dict:
    client = TestClient(app)
    s_a = {"X-Session-ID": "audit-sec-session-a"}
    s_b = {"X-Session-ID": "audit-sec-session-b"}
    report: dict = {"datasets": {}, "security": {}, "bonus_features": {}}

    dataset_files = [
        ("A_Retail", "dataset_a_retail_50k.csv"),
        ("B_Bike", "dataset_b_bike_hour.csv"),
        ("C_DowJones", "dataset_c_dow_jones.csv"),
        ("D_Heart", "dataset_d_heart_cleveland.csv"),
        ("E_WideEnergy", "dataset_e_energy_wide.csv"),
        ("F_Adversarial", "dataset_f_adversarial.csv"),
    ]

    ds_ids: dict[str, str] = {}
    for label, fname in dataset_files:
        # Use isolated session per upload to avoid 5-dataset session cap
        hdr = {"X-Session-ID": f"audit-ds-{label}"}
        raw = (PREP / fname).read_bytes()
        t0 = time.perf_counter()
        up = client.post("/api/datasets/upload", headers=hdr, files={"files": (fname, raw, "text/csv")})
        up_ms = round((time.perf_counter() - t0) * 1000, 1)
        if up.status_code != 200:
            report["datasets"][label] = {"upload_status": up.status_code, "error": up.json()}
            continue
        prof = up.json()["uploaded"][0]
        ds_id = prof["dataset_id"]
        ds_ids[label] = ds_id

        dash = client.get(f"/api/datasets/{ds_id}/dashboard", headers=hdr)
        qual = client.get(f"/api/datasets/{ds_id}/quality", headers=hdr)
        anom = client.get(f"/api/datasets/{ds_id}/anomalies", headers=hdr)
        prev = client.get(f"/api/datasets/{ds_id}/preview?page=1&page_size=5", headers=hdr)
        intel = client.get(f"/api/datasets/{ds_id}/intelligence", headers=hdr)

        entry: dict = {
            "upload_ms": up_ms,
            "rows": prof["row_count"],
            "cols": prof["column_count"],
            "types": {c["name"]: c["semantic_type"] for c in prof["columns"]},
            "dashboard_status": dash.status_code,
            "quality_status": qual.status_code,
            "anomalies_status": anom.status_code,
            "anomaly_count": anom.json()["total_anomalies"] if anom.status_code == 200 else None,
            "quality_issues": [i["issue_type"] for i in qual.json()["issues"]] if qual.status_code == 200 else [],
            "suggestions_count": len(intel.json().get("suggested_questions", [])) if intel.status_code == 200 else 0,
        }
        if label == "F_Adversarial" and prev.status_code == 200:
            first_row = prev.json()["rows"][0]
            entry["leading_zero_preserved"] = first_row.get("lead_zero_id")
            entry["multiline_preserved"] = "\n" in str(first_row.get("notes", ""))
        report["datasets"][label] = entry

    # Security Checks
    # 1. Path traversal filename
    pt_resp = client.post(
        "/api/datasets/upload",
        headers=s_a,
        files={"files": ("../../evil_traversal.csv", b"a,b\n1,2\n", "text/csv")},
    )
    pt_name = pt_resp.json()["uploaded"][0]["filename"] if pt_resp.status_code == 200 else None

    # 2. Upload Adversarial F into s_a and test HTML Report XSS & CSV Formula Injection
    f_up = client.post(
        "/api/datasets/upload",
        headers=s_a,
        files={"files": ("dataset_f_adversarial.csv", (PREP / "dataset_f_adversarial.csv").read_bytes(), "text/csv")},
    )
    f_id = f_up.json()["uploaded"][0]["dataset_id"]

    rep_html = client.get(f"/api/datasets/{f_id}/report", headers=s_a).text
    raw_xss_present = "<script>alert(1)</script>" in rep_html

    # 3. Cross-session isolation across ALL endpoints (datasets, dashboard, quality, anomalies, preview, report, conversation, pins, delete)
    pin_res = client.post(
        "/api/pins",
        headers=s_a,
        json={"dataset_id": f_id, "title": "Secret Pin", "item_type": "answer", "payload": {"answer": "secret"}},
    )
    pin_id = pin_res.json().get("pin_id") if pin_res.status_code == 200 else None

    cross_checks = {
        "dashboard": client.get(f"/api/datasets/{f_id}/dashboard", headers=s_b).status_code,
        "preview": client.get(f"/api/datasets/{f_id}/preview", headers=s_b).status_code,
        "quality": client.get(f"/api/datasets/{f_id}/quality", headers=s_b).status_code,
        "anomalies": client.get(f"/api/datasets/{f_id}/anomalies", headers=s_b).status_code,
        "report": client.get(f"/api/datasets/{f_id}/report", headers=s_b).status_code,
        "conversation": client.get(f"/api/datasets/{f_id}/conversation", headers=s_b).status_code,
        "query": client.post(f"/api/datasets/{f_id}/query", headers=s_b, json={"question": "What is this dataset about?"}).status_code,
        "delete_dataset": client.delete(f"/api/datasets/{f_id}", headers=s_b).status_code,
        "list_pins_other_session": len(client.get("/api/pins", headers=s_b).json()),
        "delete_pin_other_session": client.delete(f"/api/pins/{pin_id}", headers=s_b).status_code if pin_id else None,
    }

    # 4. Deleted dataset cleanup check: delete f_id in s_a and verify chat/query/report cannot access it
    del_resp = client.delete(f"/api/datasets/{f_id}", headers=s_a)
    after_del_conv = client.get(f"/api/datasets/{f_id}/conversation", headers=s_a).status_code
    after_del_query = client.post(f"/api/datasets/{f_id}/query", headers=s_a, json={"question": "How many rows?"}).status_code

    # 5. Missing X-Session-ID header check (does backend share a "default-session"?)
    no_hdr_1 = client.post("/api/datasets/samples/sales_data.csv")
    no_hdr_id = no_hdr_1.json()["dataset_id"]
    no_hdr_2_list = client.get("/api/datasets").json()
    default_session_shared = any(d["dataset_id"] == no_hdr_id for d in no_hdr_2_list)

    # 6. Bonus features check: Multi-file join + Cleaning
    sales_1 = client.post("/api/datasets/samples/sales_data.csv", headers=s_a).json()["dataset_id"]
    clean_res = client.post(
        f"/api/datasets/{sales_1}/clean",
        headers=s_a,
        json={"operations": ["drop_duplicates", "trim_whitespace"]},
    )

    report["security"] = {
        "path_traversal_sanitized_filename": pt_name,
        "html_report_unescaped_script_tag": raw_xss_present,
        "cross_session_checks": cross_checks,
        "after_delete_conversation_status": after_del_conv,
        "after_delete_query_status": after_del_query,
        "missing_session_header_shares_default_session": default_session_shared,
    }
    report["bonus_features"] = {
        "cleaning_status": clean_res.status_code,
        "cleaning_creates_new_dataset": clean_res.json().get("new_dataset_id") != sales_1 if clean_res.status_code == 200 else False,
    }

    out_path = AUDIT / "results" / "01_csv_and_security.json"
    out_path.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    print(f"Saved {out_path}")
    return report


if __name__ == "__main__":
    r = run()
    print(json.dumps(r, indent=2, default=str))
