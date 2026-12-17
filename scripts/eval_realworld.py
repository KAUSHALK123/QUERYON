"""Real-world end-to-end evaluation harness for UCI Online Retail & Bike Sharing."""

import json
from pathlib import Path
import sys
import time

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.main import app  # noqa: E402


def timed_request(fn):
    t0 = time.perf_counter()
    resp = fn()
    dt = round((time.perf_counter() - t0) * 1000, 1)
    return resp, dt


def run_eval() -> dict:
    client = TestClient(app)
    headers = {"X-Session-ID": "realworld-eval-session-001"}
    report: dict = {"retail": {}, "bike": {}, "contextual_bike": [], "conversation_isolation": {}}

    retail_path = ROOT / "real_world_data" / "online_retail_50k.csv"
    bike_path = ROOT / "real_world_data" / "bike_sharing_hour.csv"

    # --- 1. Upload & Core Endpoints: Online Retail (50,000 x 8) ---
    with open(retail_path, "rb") as f:
        resp, upload_ms = timed_request(
            lambda: client.post(
                "/api/datasets/upload",
                headers=headers,
                files={"files": ("online_retail_50k.csv", f, "text/csv")},
            )
        )
    assert resp.status_code == 200, resp.text
    retail_id = resp.json()["uploaded"][0]["dataset_id"]

    _, intel_ms = timed_request(lambda: client.get(f"/api/datasets/{retail_id}/intelligence", headers=headers))
    dash_resp, dash_ms = timed_request(lambda: client.get(f"/api/datasets/{retail_id}/dashboard", headers=headers))
    qual_resp, qual_ms = timed_request(lambda: client.get(f"/api/datasets/{retail_id}/quality", headers=headers))
    anom_resp, anom_ms = timed_request(lambda: client.get(f"/api/datasets/{retail_id}/anomalies", headers=headers))
    prev_resp, prev_ms = timed_request(
        lambda: client.get(f"/api/datasets/{retail_id}/preview?page=1&page_size=25", headers=headers)
    )
    retail_chart_resp = client.post(
        f"/api/datasets/{retail_id}/chart",
        headers=headers,
        json={"chart_type": "bar", "x_column": "Country", "y_column": "Quantity", "aggregation": "sum", "limit": 10},
    )
    retail_chart_data = retail_chart_resp.json().get("data", []) if retail_chart_resp.status_code == 200 else []

    report["retail"]["timings_ms"] = {
        "upload_profile": upload_ms,
        "intelligence": intel_ms,
        "dashboard": dash_ms,
        "quality": qual_ms,
        "anomalies": anom_ms,
        "explorer_page1": prev_ms,
    }
    report["retail"]["quality_summary"] = {
        "rows": prev_resp.json()["total_rows"],
        "duplicate_rows": qual_resp.json()["duplicate_rows"],
        "missing_cells": qual_resp.json()["total_missing_cells"],
        "anomaly_count": anom_resp.json()["total_anomalies"],
    }

    retail_questions = [
        ("What is this dataset about?", None),
        ("How many transaction records are present?", None),
        ("How many unique invoices are present?", None),
        ("What are the top five countries by quantity sold?", None),
        ("Which products have the highest transaction quantities?", None),
        ("What are the monthly transaction trends?", None),
        ("Which customers have the highest calculated transaction value?", None),
        ("Are there missing customer identifiers?", None),
        ("Are there unusual quantities or prices?", None),
        (
            "Explain the current chart.",
            {
                "chart_type": "bar",
                "x_column": "Country",
                "y_column": "Quantity",
                "aggregation": "sum",
                "title": "Quantity by Country",
                "data": retail_chart_data,
            },
        ),
        ("What important business patterns can be identified?", None),
    ]

    retail_results = []
    for q, chart_ctx in retail_questions:
        payload = {"question": q, "mode": "smart"}
        if chart_ctx:
            payload["chart_context"] = chart_ctx
        qr, q_ms = timed_request(lambda p=payload: client.post(f"/api/datasets/{retail_id}/query", headers=headers, json=p))
        data = qr.json()
        retail_results.append({
            "question": q,
            "status": qr.status_code,
            "route": data.get("route"),
            "analysis_type": (data.get("provenance") or {}).get("analysis_type"),
            "answer_preview": (data.get("answer") or "")[:200],
            "sql": data.get("sql"),
            "row_count": len(data.get("rows") or []),
            "clarification_options": data.get("clarification_options") or [],
            "llm_called": data.get("llm_called"),
            "time_ms": q_ms,
        })
    report["retail"]["questions"] = retail_results

    # --- 2. Upload & Core Endpoints: Bike Sharing (17,379 x 17) ---
    with open(bike_path, "rb") as f:
        resp, upload_ms = timed_request(
            lambda: client.post(
                "/api/datasets/upload",
                headers=headers,
                files={"files": ("bike_sharing_hour.csv", f, "text/csv")},
            )
        )
    assert resp.status_code == 200, resp.text
    bike_id = resp.json()["uploaded"][0]["dataset_id"]

    _, intel_ms = timed_request(lambda: client.get(f"/api/datasets/{bike_id}/intelligence", headers=headers))
    dash_resp, dash_ms = timed_request(lambda: client.get(f"/api/datasets/{bike_id}/dashboard", headers=headers))
    qual_resp, qual_ms = timed_request(lambda: client.get(f"/api/datasets/{bike_id}/quality", headers=headers))
    anom_resp, anom_ms = timed_request(lambda: client.get(f"/api/datasets/{bike_id}/anomalies", headers=headers))
    prev_resp, prev_ms = timed_request(
        lambda: client.get(f"/api/datasets/{bike_id}/preview?page=1&page_size=25", headers=headers)
    )

    report["bike"]["timings_ms"] = {
        "upload_profile": upload_ms,
        "intelligence": intel_ms,
        "dashboard": dash_ms,
        "quality": qual_ms,
        "anomalies": anom_ms,
        "explorer_page1": prev_ms,
    }
    report["bike"]["quality_summary"] = {
        "rows": prev_resp.json()["total_rows"],
        "duplicate_rows": qual_resp.json()["duplicate_rows"],
        "missing_cells": qual_resp.json()["total_missing_cells"],
        "anomaly_count": anom_resp.json()["total_anomalies"],
    }

    bike_questions = [
        "What does this dataset represent?",
        "What does each record mean?",
        "What is the total number of rentals?",
        "Which hour has the highest average rental count?",
        "Compare working days and non-working days.",
        "Show monthly rental trends.",
        "Which season has the highest average rental count?",
        "What is the relationship between temperature and rentals?",
        "Explain unusual rental observations.",
        "What important patterns exist in the data?",
        "What does workingday mean?",
        "What is the capital of France?",
    ]
    bike_results = []
    for q in bike_questions:
        qr, q_ms = timed_request(
            lambda qq=q: client.post(
                f"/api/datasets/{bike_id}/query",
                headers=headers,
                json={"question": qq, "mode": "smart"},
            )
        )
        data = qr.json()
        bike_results.append({
            "question": q,
            "status": qr.status_code,
            "route": data.get("route"),
            "analysis_type": (data.get("provenance") or {}).get("analysis_type"),
            "answer_preview": (data.get("answer") or "")[:200],
            "sql": data.get("sql"),
            "row_count": len(data.get("rows") or []),
            "clarification_options": data.get("clarification_options") or [],
            "llm_called": data.get("llm_called"),
            "time_ms": q_ms,
        })
    report["bike"]["questions"] = bike_results

    # --- 3. Contextual Conversation Test on Bike Sharing (Fresh Chat after clear) ---
    client.delete(f"/api/datasets/{bike_id}/conversation", headers=headers)
    contextual_flow = [
        "What is this dataset about?",
        "Which metrics are important?",
        "Show the most important metric over time.",
        "Explain this graph.",
        "Why does this peak occur?",
        "Compare this period with the previous period.",
    ]
    last_chart_ctx = None
    for q in contextual_flow:
        payload: dict = {"question": q, "mode": "smart"}
        if last_chart_ctx and ("graph" in q.lower() or "chart" in q.lower()):
            payload["chart_context"] = last_chart_ctx
        qr, q_ms = timed_request(
            lambda p=payload: client.post(f"/api/datasets/{bike_id}/query", headers=headers, json=p)
        )
        data = qr.json()
        chart = data.get("chart")
        if chart:
            last_chart_ctx = {
                "chart_type": chart.get("chart_type"),
                "x_column": chart.get("x_label"),
                "y_column": chart.get("y_label"),
                "aggregation": chart.get("aggregation"),
                "title": chart.get("title"),
                "data": chart.get("data", []),
            }
        report["contextual_bike"].append({
            "question": q,
            "route": data.get("route"),
            "analysis_type": (data.get("provenance") or {}).get("analysis_type"),
            "answer_preview": (data.get("answer") or "")[:200],
            "sql": data.get("sql"),
            "has_chart": bool(chart),
            "time_ms": q_ms,
        })

    # --- 4. Verify Dataset Switching & 1-chat-per-dataset isolation ---
    retail_conv = client.get(f"/api/datasets/{retail_id}/conversation", headers=headers).json()
    bike_conv = client.get(f"/api/datasets/{bike_id}/conversation", headers=headers).json()
    report["conversation_isolation"] = {
        "retail_chat_id": retail_conv["chat_id"],
        "retail_messages": len(retail_conv["messages"]),
        "bike_chat_id": bike_conv["chat_id"],
        "bike_messages": len(bike_conv["messages"]),
        "separate_chats": retail_conv["chat_id"] != bike_conv["chat_id"],
    }
    return report


if __name__ == "__main__":
    res = run_eval()
    print(json.dumps(res, indent=2, default=str))
